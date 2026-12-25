import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, authAccounts } from "@/lib/db/schema";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import { verifyPassword } from "@/modules/auth-access/server";
import {
  createCommittee,
  listCommittees,
  resetCommitteePassword,
  setCommitteeStatus,
  updateCommittee,
} from "../server";

const ADMIN: AuthenticatedActor = {
  id: DEV_SEED_IDS.adminUserId,
  fullName: "Admin GENSUS",
  email: "admin@gensus.local",
  username: "admin",
  role: "admin",
  accountStatus: "active",
  mustChangePassword: false,
};

const PANITIA: AuthenticatedActor = {
  id: DEV_SEED_IDS.panitiaActiveUserId,
  fullName: "Panitia Lapangan 1",
  email: "panitia1@gensus.local",
  username: "panitia1",
  role: "panitia",
  accountStatus: "active",
  mustChangePassword: false,
};

describe("committees deep module", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("allows Admin to create, update, deactivate/activate, and reset password with audit logs", async () => {
    const created = await createCommittee(conn.db, ADMIN, {
      fullName: "Panitia Baru",
      email: "panitia3@gensus.local",
      username: "panitia3",
      role: "panitia",
      password: "PasswordBaru123!",
    });

    expect(created.role).toBe("panitia");
    expect(created.accountStatus).toBe("active");

    const updated = await updateCommittee(conn.db, ADMIN, created.id, {
      fullName: "Panitia Baru Updated",
      email: "panitia3@gensus.local",
      username: "panitia3",
      role: "panitia",
    });
    expect(updated.fullName).toBe("Panitia Baru Updated");

    const deactivated = await setCommitteeStatus(conn.db, ADMIN, created.id, "inactive");
    expect(deactivated.accountStatus).toBe("inactive");

    await resetCommitteePassword(conn.db, ADMIN, created.id, "ResetPass999!");
    const [accountRow] = await conn.db
      .select()
      .from(authAccounts)
      .where(eq(authAccounts.userId, created.id));
    expect(accountRow?.password).toBeTruthy();
    await expect(verifyPassword("ResetPass999!", accountRow?.password ?? "")).resolves.toBe(true);

    const logs = await conn.db
      .select({ action: auditLogs.action, afterValue: auditLogs.afterValue })
      .from(auditLogs)
      .where(eq(auditLogs.targetId, created.id));
    expect(logs.map((l) => l.action)).toEqual([
      "COMMITTEE_CREATE",
      "COMMITTEE_UPDATE",
      "COMMITTEE_DEACTIVATE",
      "COMMITTEE_UPDATE",
    ]);
    // Security rule: never store plaintext password in audit logs
    expect(JSON.stringify(logs)).not.toContain("PasswordBaru123!");
    expect(JSON.stringify(logs)).not.toContain("ResetPass999!");
  });

  it("prevents deactivating or downgrading the last active Admin and blocks Panitia access", async () => {
    await expect(
      setCommitteeStatus(conn.db, ADMIN, DEV_SEED_IDS.adminUserId, "inactive"),
    ).rejects.toThrow(ValidationError);

    await expect(
      updateCommittee(conn.db, ADMIN, DEV_SEED_IDS.adminUserId, {
        fullName: "Admin GENSUS",
        email: "admin@gensus.local",
        username: "admin",
        role: "panitia",
      }),
    ).rejects.toThrow(ValidationError);

    await expect(listCommittees(conn.db, PANITIA)).rejects.toThrow(ForbiddenError);
  });
});
