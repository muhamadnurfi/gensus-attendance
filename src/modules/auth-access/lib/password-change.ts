import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/lib/db";
import { authAccounts, authUsers } from "@/lib/db/schema";
import { NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditLog } from "@/modules/audit/server";
import type { AuthenticatedActor } from "../permissions";
import { hashPasswordPbkdf2, verifyPasswordPbkdf2 } from "./password";

export const ChangeOwnPasswordInputSchema = z
  .object({
    currentPassword: z.string().min(1, "Masukkan password saat ini."),
    newPassword: z
      .string()
      .min(8, "Password baru minimal 8 karakter.")
      .max(128, "Password baru maksimal 128 karakter."),
    confirmPassword: z.string().min(1, "Masukkan konfirmasi password baru."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Konfirmasi password baru tidak cocok.",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "Password baru tidak boleh sama dengan password saat ini.",
    path: ["newPassword"],
  });

export type ChangeOwnPasswordInput = z.infer<typeof ChangeOwnPasswordInputSchema>;

/**
 * Allows an authenticated user to replace their current/temporary password with a new one.
 * Always verifies the current password against the stored PBKDF2 hash, updates the credential
 * account inside a transaction, clears `must_change_password`, and keeps the active login session valid.
 */
export async function changeOwnPasswordRepo(
  db: Database,
  actor: AuthenticatedActor,
  rawInput: ChangeOwnPasswordInput,
): Promise<AuthenticatedActor> {
  const parsed = ChangeOwnPasswordInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Data perubahan password tidak valid.",
    );
  }

  const { currentPassword, newPassword } = parsed.data;

  const [account] = await db
    .select({
      id: authAccounts.id,
      password: authAccounts.password,
    })
    .from(authAccounts)
    .where(and(eq(authAccounts.userId, actor.id), eq(authAccounts.providerId, "credential")))
    .limit(1);

  if (!account?.password) {
    throw new NotFoundError("Kredensial password untuk akun ini tidak ditemukan.");
  }

  const isCurrentValid = await verifyPasswordPbkdf2(currentPassword, account.password);
  if (!isCurrentValid) {
    throw new ValidationError("Password saat ini tidak cocok. Periksa kembali dan coba lagi.");
  }

  const nextHash = await hashPasswordPbkdf2(newPassword);
  const now = new Date();

  return db.transaction(async (tx) => {
    await tx
      .update(authAccounts)
      .set({
        password: nextHash,
        updatedAt: now,
      })
      .where(eq(authAccounts.id, account.id));

    const [updatedUser] = await tx
      .update(authUsers)
      .set({
        mustChangePassword: false,
        updatedAt: now,
      })
      .where(eq(authUsers.id, actor.id))
      .returning();

    if (!updatedUser) {
      throw new NotFoundError("Akun pengguna tidak ditemukan.");
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "COMMITTEE_UPDATE",
      targetType: "auth",
      targetId: actor.id,
      summary: actor.mustChangePassword
        ? `Menyelesaikan penggantian password wajib (${actor.email})`
        : `Mengganti password akun (${actor.email})`,
      beforeValue: { mustChangePassword: actor.mustChangePassword },
      afterValue: { passwordChanged: true, mustChangePassword: false },
    });

    return {
      id: updatedUser.id,
      fullName: updatedUser.name,
      email: updatedUser.email,
      username: updatedUser.username ?? null,
      role: updatedUser.role,
      accountStatus: updatedUser.accountStatus,
      mustChangePassword: updatedUser.mustChangePassword,
    };
  });
}
