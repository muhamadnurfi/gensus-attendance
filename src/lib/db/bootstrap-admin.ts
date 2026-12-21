import { and, count, eq, or } from "drizzle-orm";
import { z } from "zod";
import { DuplicateRecordError, ValidationError } from "@/lib/errors";
import { recordAuditLog } from "@/modules/audit/server";
import { hashPassword } from "@/modules/auth-access/server";
import type { Database } from "./index";
import { authAccounts, authUsers } from "./schema";

export const BootstrapAdminInputSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap Admin minimal 2 karakter.")
    .max(120, "Nama lengkap Admin maksimal 120 karakter."),
  email: z.string().trim().toLowerCase().email("Format email Admin tidak valid."),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,32}$/, "Username Admin harus 3–32 karakter (huruf, angka, ., _, -)."),
  password: z
    .string()
    .min(12, "Password Admin production minimal 12 karakter.")
    .max(128, "Password maksimal 128 karakter.")
    .refine(
      (value) =>
        /[A-Z]/.test(value) &&
        /[a-z]/.test(value) &&
        /[0-9]/.test(value) &&
        /[^A-Za-z0-9]/.test(value),
      "Password Admin production harus mengandung huruf besar, huruf kecil, angka, dan simbol.",
    ),
});

export type BootstrapAdminInput = z.input<typeof BootstrapAdminInputSchema>;

export type BootstrapAdminResult =
  | {
      status: "created";
      admin: {
        id: string;
        fullName: string;
        email: string;
        username: string;
        role: "admin";
      };
    }
  | {
      status: "already_initialized";
      existingAdminCount: number;
    };

/**
 * Safely creates the very first active Admin account in a fresh database (e.g. gensus-prod).
 *
 * Security invariants (PRD 7.3 & Stage 10):
 * - Enforces strong 12+ character password complexity.
 * - Atomic transaction: refuses to overwrite or add another Admin if ANY active Admin already exists.
 * - Hashes password using ADR 0002 WebCrypto PBKDF2 (100,000 iterations) and never returns or logs plaintext.
 * - Writes an immutable `COMMITTEE_CREATE` Audit Log entry with `actorRole: "system"`.
 */
export async function bootstrapInitialAdmin(
  db: Database,
  rawInput: BootstrapAdminInput,
): Promise<BootstrapAdminResult> {
  const parsed = BootstrapAdminInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Data bootstrap Admin tidak valid.",
    );
  }

  const input = parsed.data;
  const passwordHash = await hashPassword(input.password);

  return db.transaction(async (tx) => {
    const [activeAdminCountRow] = await tx
      .select({ value: count() })
      .from(authUsers)
      .where(
        and(
          eq(authUsers.role, "admin"),
          eq(authUsers.accountStatus, "active"),
          eq(authUsers.banned, false),
        ),
      );

    const existingAdminCount = activeAdminCountRow?.value ?? 0;
    if (existingAdminCount > 0) {
      return {
        status: "already_initialized",
        existingAdminCount,
      };
    }

    const [conflict] = await tx
      .select({ id: authUsers.id })
      .from(authUsers)
      .where(or(eq(authUsers.email, input.email), eq(authUsers.username, input.username)))
      .limit(1);

    if (conflict) {
      throw new DuplicateRecordError(
        "Email atau username sudah terdaftar pada akun lain di database ini.",
      );
    }

    const userId = crypto.randomUUID();
    const now = new Date();

    await tx.insert(authUsers).values({
      id: userId,
      name: input.fullName,
      email: input.email,
      emailVerified: true,
      username: input.username,
      displayUsername: input.username,
      role: "admin",
      accountStatus: "active",
      banned: false,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(authAccounts).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(tx, {
      actorId: null,
      actorName: "System Bootstrap",
      actorRole: "system",
      action: "COMMITTEE_CREATE",
      targetType: "committee",
      targetId: userId,
      summary: `Bootstrap akun Admin awal (${input.email})`,
      afterValue: {
        fullName: input.fullName,
        email: input.email,
        username: input.username,
        role: "admin",
        accountStatus: "active",
      },
    });

    return {
      status: "created",
      admin: {
        id: userId,
        fullName: input.fullName,
        email: input.email,
        username: input.username,
        role: "admin",
      },
    };
  });
}
