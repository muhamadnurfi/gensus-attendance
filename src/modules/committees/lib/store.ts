import { and, asc, count, eq, ilike, ne, or } from "drizzle-orm";
import type { Database } from "@/lib/db";
import {
  type AccountStatus,
  type AuthUserRow,
  authAccounts,
  authSessions,
  authUsers,
} from "@/lib/db/schema";
import { DuplicateRecordError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditLog } from "@/modules/audit/server";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import { hashPassword } from "@/modules/auth-access/server";
import {
  type CommitteeListFilters,
  type CommitteeRecord,
  type CreateCommitteeInput,
  CreateCommitteeInputSchema,
  ResetCommitteePasswordSchema,
  type UpdateCommitteeInput,
  UpdateCommitteeInputSchema,
} from "../types";

function mapCommittee(row: AuthUserRow): CommitteeRecord {
  return {
    id: row.id,
    fullName: row.name,
    email: row.email,
    username: row.username ?? null,
    role: row.role,
    accountStatus: row.accountStatus,
    mustChangePassword: row.mustChangePassword,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function countOtherActiveAdmins(db: Database, excludeUserId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(authUsers)
    .where(
      and(
        eq(authUsers.role, "admin"),
        eq(authUsers.accountStatus, "active"),
        eq(authUsers.banned, false),
        ne(authUsers.id, excludeUserId),
      ),
    );
  return row?.value ?? 0;
}

export async function listCommitteesRepo(
  db: Database,
  filters: CommitteeListFilters = {},
): Promise<CommitteeRecord[]> {
  const conditions = [];

  if (filters.role) {
    conditions.push(eq(authUsers.role, filters.role));
  }
  if (filters.accountStatus) {
    conditions.push(eq(authUsers.accountStatus, filters.accountStatus));
  }

  const trimmed = filters.search?.trim();
  if (trimmed) {
    const pattern = `%${trimmed}%`;
    conditions.push(
      or(
        ilike(authUsers.name, pattern),
        ilike(authUsers.email, pattern),
        ilike(authUsers.username, pattern),
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const rows = await db
    .select()
    .from(authUsers)
    .where(whereClause)
    .orderBy(asc(authUsers.role), asc(authUsers.name));

  return rows.map(mapCommittee);
}

export async function createCommitteeRepo(
  db: Database,
  actor: AuthenticatedActor,
  rawInput: CreateCommitteeInput,
): Promise<CommitteeRecord> {
  const parsed = CreateCommitteeInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Data akun Committee tidak valid.",
    );
  }

  const data = parsed.data;
  const passwordHash = await hashPassword(data.password);

  return db.transaction(async (tx) => {
    const [existingEmail] = await tx
      .select({ id: authUsers.id })
      .from(authUsers)
      .where(eq(authUsers.email, data.email))
      .limit(1);

    if (existingEmail) {
      throw new DuplicateRecordError(`Email "${data.email}" sudah terdaftar.`);
    }

    if (data.username) {
      const [existingUsername] = await tx
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(eq(authUsers.username, data.username))
        .limit(1);

      if (existingUsername) {
        throw new DuplicateRecordError(`Username "${data.username}" sudah digunakan.`);
      }
    }

    const userId = crypto.randomUUID();
    const [created] = await tx
      .insert(authUsers)
      .values({
        id: userId,
        name: data.fullName,
        email: data.email,
        emailVerified: true,
        username: data.username ?? null,
        displayUsername: data.username ?? null,
        role: data.role,
        accountStatus: "active",
        banned: false,
      })
      .returning();

    if (!created) {
      throw new Error("Gagal membuat akun Committee.");
    }

    await tx.insert(authAccounts).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
    });

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "COMMITTEE_CREATE",
      targetType: "committee",
      targetId: created.id,
      summary: `Membuat akun ${created.role} untuk ${created.name} (${created.email})`,
      beforeValue: null,
      afterValue: {
        fullName: created.name,
        email: created.email,
        username: created.username,
        role: created.role,
        accountStatus: created.accountStatus,
      },
    });

    return mapCommittee(created);
  });
}

export async function updateCommitteeRepo(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  rawInput: UpdateCommitteeInput,
): Promise<CommitteeRecord> {
  const parsed = UpdateCommitteeInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Data akun Committee tidak valid.",
    );
  }

  const data = parsed.data;

  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(authUsers).where(eq(authUsers.id, id)).limit(1);
    if (!existing) {
      throw new NotFoundError("Akun Committee tidak ditemukan.");
    }

    if (existing.role === "admin" && data.role !== "admin") {
      const otherAdmins = await countOtherActiveAdmins(tx, id);
      if (otherAdmins === 0) {
        throw new ValidationError(
          "Tidak dapat mengubah role Admin aktif terakhir agar sistem tidak terkunci.",
        );
      }
    }

    const [dupEmail] = await tx
      .select({ id: authUsers.id })
      .from(authUsers)
      .where(and(eq(authUsers.email, data.email), ne(authUsers.id, id)))
      .limit(1);
    if (dupEmail) {
      throw new DuplicateRecordError(`Email "${data.email}" sudah terdaftar.`);
    }

    const nextUsername = data.username === undefined ? existing.username : data.username;
    if (nextUsername) {
      const [dupUsername] = await tx
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(and(eq(authUsers.username, nextUsername), ne(authUsers.id, id)))
        .limit(1);
      if (dupUsername) {
        throw new DuplicateRecordError(`Username "${nextUsername}" sudah digunakan.`);
      }
    }

    const [updated] = await tx
      .update(authUsers)
      .set({
        name: data.fullName,
        email: data.email,
        username: nextUsername,
        displayUsername: nextUsername,
        role: data.role,
        updatedAt: new Date(),
      })
      .where(eq(authUsers.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError("Akun Committee tidak ditemukan.");
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "COMMITTEE_UPDATE",
      targetType: "committee",
      targetId: updated.id,
      summary: `Memperbarui akun ${updated.name} (${updated.email})`,
      beforeValue: {
        fullName: existing.name,
        email: existing.email,
        username: existing.username,
        role: existing.role,
      },
      afterValue: {
        fullName: updated.name,
        email: updated.email,
        username: updated.username,
        role: updated.role,
      },
    });

    return mapCommittee(updated);
  });
}

export async function setCommitteeStatusRepo(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  accountStatus: AccountStatus,
): Promise<CommitteeRecord> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(authUsers).where(eq(authUsers.id, id)).limit(1);
    if (!existing) {
      throw new NotFoundError("Akun Committee tidak ditemukan.");
    }

    if (accountStatus === "inactive" && existing.role === "admin") {
      const otherAdmins = await countOtherActiveAdmins(tx, id);
      if (otherAdmins === 0) {
        throw new ValidationError("Tidak dapat menonaktifkan satu-satunya Admin aktif.");
      }
    }

    if (existing.accountStatus === accountStatus) {
      return mapCommittee(existing);
    }

    const isInactive = accountStatus === "inactive";
    const [updated] = await tx
      .update(authUsers)
      .set({
        accountStatus,
        banned: isInactive,
        banReason: isInactive ? "Akun dinonaktifkan oleh Admin" : null,
        updatedAt: new Date(),
      })
      .where(eq(authUsers.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError("Akun Committee tidak ditemukan.");
    }

    // Revoke all active login sessions immediately when deactivated.
    if (isInactive) {
      await tx.delete(authSessions).where(eq(authSessions.userId, id));
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: isInactive ? "COMMITTEE_DEACTIVATE" : "COMMITTEE_ACTIVATE",
      targetType: "committee",
      targetId: updated.id,
      summary: `${isInactive ? "Menonaktifkan" : "Mengaktifkan"} akun ${updated.name} (${updated.email})`,
      beforeValue: { accountStatus: existing.accountStatus },
      afterValue: { accountStatus: updated.accountStatus },
    });

    return mapCommittee(updated);
  });
}

export async function resetCommitteePasswordRepo(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  newPassword: string,
): Promise<{ id: string }> {
  const parsed = ResetCommitteePasswordSchema.safeParse({ newPassword });
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Password baru tidak valid.");
  }

  const nextHash = await hashPassword(parsed.data.newPassword);

  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(authUsers).where(eq(authUsers.id, id)).limit(1);
    if (!existing) {
      throw new NotFoundError("Akun Committee tidak ditemukan.");
    }

    const [existingAccount] = await tx
      .select({ id: authAccounts.id })
      .from(authAccounts)
      .where(and(eq(authAccounts.userId, id), eq(authAccounts.providerId, "credential")))
      .limit(1);

    const shouldRequirePasswordChange = existing.role === "panitia" || existing.id !== actor.id;
    const now = new Date();

    if (existingAccount) {
      await tx
        .update(authAccounts)
        .set({ password: nextHash, updatedAt: now })
        .where(eq(authAccounts.id, existingAccount.id));
    } else {
      await tx.insert(authAccounts).values({
        id: crypto.randomUUID(),
        accountId: id,
        providerId: "credential",
        userId: id,
        password: nextHash,
      });
    }

    await tx
      .update(authUsers)
      .set({
        mustChangePassword: shouldRequirePasswordChange,
        updatedAt: now,
      })
      .where(eq(authUsers.id, id));

    // Invalidate existing sessions so the user must authenticate with the temporary password.
    await tx.delete(authSessions).where(eq(authSessions.userId, id));

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "COMMITTEE_UPDATE",
      targetType: "committee",
      targetId: existing.id,
      summary: `Mereset password akun ${existing.name} (${existing.email})`,
      beforeValue: { mustChangePassword: existing.mustChangePassword },
      afterValue: {
        passwordReset: true,
        mustChangePassword: shouldRequirePasswordChange,
      },
    });

    return { id: existing.id };
  });
}
