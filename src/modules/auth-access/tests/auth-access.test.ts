import { desc, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, authAccounts, authSessions, authUsers } from "@/lib/db/schema";
import { DEV_SEED_CREDENTIALS, DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import {
  ForbiddenError,
  PasswordChangeRequiredError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/errors";
import { resetCommitteePassword } from "@/modules/committees/server";
import { canManageClosingRollCall, canMutateAttendance, hasPermission } from "../permissions";
import {
  changeOwnPassword,
  createAuth,
  getAuthenticatedActor,
  hashPassword,
  PBKDF2_ITERATIONS,
  requireAuthenticatedActor,
  SESSION_MAX_AGE_SECONDS,
  verifyPassword,
} from "../server";

const TEST_ENV = {
  appEnv: "test" as const,
  betterAuthSecret: "test-secret-for-vitest-at-least-32-characters-long",
  betterAuthUrl: "http://localhost:3000",
};

describe("auth-access PBKDF2 password hashing (ADR 0002)", () => {
  it("hashes and verifies passwords with versioned PBKDF2 format capped at 100,000 iterations", async () => {
    const hash = await hashPassword("Rahasia123!");
    expect(hash.startsWith(`pbkdf2_sha256$${PBKDF2_ITERATIONS}$`)).toBe(true);
    expect(PBKDF2_ITERATIONS).toBe(100_000);

    await expect(verifyPassword("Rahasia123!", hash)).resolves.toBe(true);
    await expect(verifyPassword("SalahPassword", hash)).resolves.toBe(false);
    await expect(verifyPassword("Rahasia123!", "malformed-hash")).resolves.toBe(false);
  });
});

describe("auth-access RBAC matrix (PRD Section 6)", () => {
  it("grants Admin full operational and administrative permissions", () => {
    expect(hasPermission("admin", "participant:manage")).toBe(true);
    expect(hasPermission("admin", "committee:manage")).toBe(true);
    expect(hasPermission("admin", "session:cancel")).toBe(true);
    expect(hasPermission("admin", "session:delete")).toBe(true);
    expect(hasPermission("admin", "audit:read")).toBe(true);
    expect(canMutateAttendance("admin", "scheduled")).toBe(true);
    expect(canMutateAttendance("admin", "ongoing")).toBe(true);
    expect(canMutateAttendance("admin", "completed")).toBe(true);
    expect(canMutateAttendance("admin", "cancelled")).toBe(false);
    expect(canManageClosingRollCall("admin", "completed")).toBe(true);
  });

  it("restricts Panitia to allowed operational actions only", () => {
    expect(hasPermission("panitia", "session:create")).toBe(true);
    expect(hasPermission("panitia", "session:start")).toBe(true);
    expect(hasPermission("panitia", "session:complete")).toBe(true);
    expect(canMutateAttendance("panitia", "ongoing")).toBe(true);
    expect(canManageClosingRollCall("panitia", "ongoing")).toBe(true);

    // Forbidden for Panitia per PRD 6.2
    expect(hasPermission("panitia", "participant:manage")).toBe(false);
    expect(hasPermission("panitia", "committee:manage")).toBe(false);
    expect(hasPermission("panitia", "session:cancel")).toBe(false);
    expect(hasPermission("panitia", "session:delete")).toBe(false);
    expect(hasPermission("panitia", "audit:read")).toBe(false);
    expect(canMutateAttendance("panitia", "scheduled")).toBe(false);
    expect(canMutateAttendance("panitia", "completed")).toBe(false);
    expect(canManageClosingRollCall("panitia", "completed")).toBe(false);
  });
});

describe("auth-access Better Auth integration, account status, and audit trail", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("authenticates active Admin by email and username, validates session, and logs LOGIN_SUCCESS + LOGOUT", async () => {
    const auth = createAuth(conn.db, TEST_ENV, { includeTanStackCookies: false });

    const signInResponse = await auth.api.signInUsername({
      body: {
        username: DEV_SEED_CREDENTIALS.admin.username,
        password: DEV_SEED_CREDENTIALS.admin.password,
      },
      asResponse: true,
    });
    expect(signInResponse.status).toBe(200);

    const setCookie = signInResponse.headers.get("set-cookie");
    expect(setCookie).toBeTruthy();

    const sessionHeaders = new Headers({ cookie: setCookie ?? "" });
    const actor = await requireAuthenticatedActor(conn.db, TEST_ENV, sessionHeaders, "audit:read", {
      includeTanStackCookies: false,
    });

    expect(actor.role).toBe("admin");
    expect(actor.email).toBe("admin@gensus.local");

    // Sign out must invalidate session and write LOGOUT audit log
    const signOutResponse = await auth.api.signOut({
      headers: sessionHeaders,
      asResponse: true,
    });
    expect(signOutResponse.status).toBe(200);

    const afterSignOut = await getAuthenticatedActor(conn.db, TEST_ENV, sessionHeaders, {
      includeTanStackCookies: false,
    });
    expect(afterSignOut).toBeNull();

    const logs = await conn.db.select().from(auditLogs).orderBy(desc(auditLogs.timestamp));
    const actions = logs.map((l) => l.action);
    expect(actions).toContain("LOGIN_SUCCESS");
    expect(actions).toContain("LOGOUT");
  });

  it("blocks inactive accounts from logging in and records LOGIN_FAILED", async () => {
    const auth = createAuth(conn.db, TEST_ENV, { includeTanStackCookies: false });

    const inactiveRes = await auth.api.signInEmail({
      body: { email: "panitia2@gensus.local", password: "Panitia1234!" },
      asResponse: true,
    });
    expect(inactiveRes.status).toBeGreaterThanOrEqual(400);

    const failedLogs = await conn.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "LOGIN_FAILED"));
    expect(failedLogs.length).toBeGreaterThanOrEqual(1);
  });

  it("enforces server-side RBAC and invalidates existing sessions immediately when user is deactivated", async () => {
    const auth = createAuth(conn.db, TEST_ENV, { includeTanStackCookies: false });

    const signInResponse = await auth.api.signInEmail({
      body: { email: "panitia1@gensus.local", password: "Panitia1234!" },
      asResponse: true,
    });
    expect(signInResponse.status).toBe(200);

    const sessionHeaders = new Headers({
      cookie: signInResponse.headers.get("set-cookie") ?? "",
    });

    // Panitia can create sessions, but is forbidden from reading Audit Log
    const actor = await requireAuthenticatedActor(
      conn.db,
      TEST_ENV,
      sessionHeaders,
      "session:create",
      { includeTanStackCookies: false },
    );
    expect(actor.role).toBe("panitia");

    await expect(
      requireAuthenticatedActor(conn.db, TEST_ENV, sessionHeaders, "audit:read", {
        includeTanStackCookies: false,
      }),
    ).rejects.toThrow(ForbiddenError);

    // Deactivating the user in DB immediately cuts off active session
    await conn.db
      .update(authUsers)
      .set({ accountStatus: "inactive", banned: true })
      .where(eq(authUsers.id, DEV_SEED_IDS.panitiaActiveUserId));

    await expect(
      requireAuthenticatedActor(conn.db, TEST_ENV, sessionHeaders, "session:create", {
        includeTanStackCookies: false,
      }),
    ).rejects.toThrow(UnauthorizedError);
  });

  it("enforces 12-hour maximum session lifetime and requires re-login after expiration", async () => {
    expect(SESSION_MAX_AGE_SECONDS).toBe(12 * 60 * 60);

    const auth = createAuth(conn.db, TEST_ENV, { includeTanStackCookies: false });
    const beforeSignIn = Date.now();
    const signInResponse = await auth.api.signInUsername({
      body: {
        username: DEV_SEED_CREDENTIALS.admin.username,
        password: DEV_SEED_CREDENTIALS.admin.password,
      },
      asResponse: true,
    });
    expect(signInResponse.status).toBe(200);

    const setCookie = signInResponse.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`Max-Age=${SESSION_MAX_AGE_SECONDS}`);

    const sessionHeaders = new Headers({ cookie: setCookie });

    // Confirm persisted expiresAt is strictly ~12 hours from creation
    const [sessionRow] = await conn.db
      .select()
      .from(authSessions)
      .where(eq(authSessions.userId, DEV_SEED_IDS.adminUserId))
      .orderBy(desc(authSessions.createdAt))
      .limit(1);
    expect(sessionRow).toBeDefined();
    const lifetimeMs = (sessionRow?.expiresAt.getTime() ?? 0) - beforeSignIn;
    expect(lifetimeMs).toBeGreaterThanOrEqual((SESSION_MAX_AGE_SECONDS - 60) * 1000);
    expect(lifetimeMs).toBeLessThanOrEqual((SESSION_MAX_AGE_SECONDS + 60) * 1000);

    // Simulate session expiration in PostgreSQL -> server MUST reject immediately
    await conn.db
      .update(authSessions)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(authSessions.id, sessionRow?.id ?? ""));

    await expect(
      getAuthenticatedActor(conn.db, TEST_ENV, sessionHeaders, { includeTanStackCookies: false }),
    ).resolves.toBeNull();
    await expect(
      requireAuthenticatedActor(conn.db, TEST_ENV, sessionHeaders, undefined, {
        includeTanStackCookies: false,
      }),
    ).rejects.toThrow(UnauthorizedError);

    // Re-login issues a fresh valid 12-hour session
    const reloginResponse = await auth.api.signInUsername({
      body: {
        username: DEV_SEED_CREDENTIALS.admin.username,
        password: DEV_SEED_CREDENTIALS.admin.password,
      },
      asResponse: true,
    });
    expect(reloginResponse.status).toBe(200);
    const freshHeaders = new Headers({ cookie: reloginResponse.headers.get("set-cookie") ?? "" });
    const reauthedActor = await requireAuthenticatedActor(
      conn.db,
      TEST_ENV,
      freshHeaders,
      undefined,
      { includeTanStackCookies: false },
    );
    expect(reauthedActor.email).toBe("admin@gensus.local");
  });

  it("rejects public sign-up (PRD 7.3 — no public Admin or Committee registration)", async () => {
    const auth = createAuth(conn.db, TEST_ENV, { includeTanStackCookies: false });

    const signUpRes = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: "Intruder",
          email: "intruder@example.com",
          password: "Password123!",
        }),
      }),
    );

    expect(signUpRes.status).toBeGreaterThanOrEqual(400);
  });

  it("enforces mandatory password reset end-to-end after Admin resets a Panitia password", async () => {
    const auth = createAuth(conn.db, TEST_ENV, { includeTanStackCookies: false });
    const tempPassword = "TempReset#2026";
    const finalPassword = "PanitiaBaru#2026";

    // 1. Existing Panitia logs in normally before reset -> mustChangePassword is false
    const preResetLogin = await auth.api.signInEmail({
      body: { email: "panitia1@gensus.local", password: "Panitia1234!" },
      asResponse: true,
    });
    expect(preResetLogin.status).toBe(200);
    const oldHeaders = new Headers({ cookie: preResetLogin.headers.get("set-cookie") ?? "" });
    const preActor = await requireAuthenticatedActor(conn.db, TEST_ENV, oldHeaders, undefined, {
      includeTanStackCookies: false,
    });
    expect(preActor.mustChangePassword).toBe(false);

    // 2. Admin resets Panitia password -> old session revoked, mustChangePassword set true, no plaintext logged
    const adminLogin = await auth.api.signInUsername({
      body: {
        username: DEV_SEED_CREDENTIALS.admin.username,
        password: DEV_SEED_CREDENTIALS.admin.password,
      },
      asResponse: true,
    });
    const adminHeaders = new Headers({ cookie: adminLogin.headers.get("set-cookie") ?? "" });
    const adminActor = await requireAuthenticatedActor(
      conn.db,
      TEST_ENV,
      adminHeaders,
      "committee:manage",
      { includeTanStackCookies: false },
    );

    await resetCommitteePassword(
      conn.db,
      adminActor,
      DEV_SEED_IDS.panitiaActiveUserId,
      tempPassword,
    );

    // Old Panitia session must be immediately invalidated
    await expect(
      requireAuthenticatedActor(conn.db, TEST_ENV, oldHeaders, undefined, {
        includeTanStackCookies: false,
      }),
    ).rejects.toThrow(UnauthorizedError);

    // Audit log must never store temporary password in plaintext
    const resetLogs = await conn.db.select().from(auditLogs).orderBy(desc(auditLogs.timestamp));
    expect(JSON.stringify(resetLogs)).not.toContain(tempPassword);

    // 3. Panitia logs in with temporary password
    const tempLogin = await auth.api.signInEmail({
      body: { email: "panitia1@gensus.local", password: tempPassword },
      asResponse: true,
    });
    expect(tempLogin.status).toBe(200);
    const tempHeaders = new Headers({ cookie: tempLogin.headers.get("set-cookie") ?? "" });

    const pendingActor = await getAuthenticatedActor(conn.db, TEST_ENV, tempHeaders, {
      includeTanStackCookies: false,
    });
    expect(pendingActor?.mustChangePassword).toBe(true);

    // 4. Server-side enforcement blocks all regular app endpoints while mustChangePassword === true
    await expect(
      requireAuthenticatedActor(conn.db, TEST_ENV, tempHeaders, undefined, {
        includeTanStackCookies: false,
      }),
    ).rejects.toThrow(PasswordChangeRequiredError);

    await expect(
      requireAuthenticatedActor(conn.db, TEST_ENV, tempHeaders, "session:read", {
        includeTanStackCookies: false,
      }),
    ).rejects.toThrow(PasswordChangeRequiredError);

    // 5. Client cannot manipulate mustChangePassword via Better Auth update-user endpoint
    await auth.handler(
      new Request("http://localhost:3000/api/auth/update-user", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: tempHeaders.get("cookie") ?? "",
        },
        body: JSON.stringify({ mustChangePassword: false }),
      }),
    );
    const afterTamperAttempt = await getAuthenticatedActor(conn.db, TEST_ENV, tempHeaders, {
      includeTanStackCookies: false,
    });
    expect(afterTamperAttempt?.mustChangePassword).toBe(true);

    // 6. Password-change endpoint IS allowed with allowPasswordResetPending: true
    const allowedPendingActor = await requireAuthenticatedActor(
      conn.db,
      TEST_ENV,
      tempHeaders,
      undefined,
      { includeTanStackCookies: false, allowPasswordResetPending: true },
    );

    // Rejects wrong current password, mismatched confirmation, short password, and reusing temp password
    await expect(
      changeOwnPassword(conn.db, allowedPendingActor, {
        currentPassword: "WrongTempPassword!",
        newPassword: finalPassword,
        confirmPassword: finalPassword,
      }),
    ).rejects.toThrow(ValidationError);

    await expect(
      changeOwnPassword(conn.db, allowedPendingActor, {
        currentPassword: tempPassword,
        newPassword: tempPassword,
        confirmPassword: tempPassword,
      }),
    ).rejects.toThrow(ValidationError);

    await expect(
      changeOwnPassword(conn.db, allowedPendingActor, {
        currentPassword: tempPassword,
        newPassword: "short",
        confirmPassword: "short",
      }),
    ).rejects.toThrow(ValidationError);

    await expect(
      changeOwnPassword(conn.db, allowedPendingActor, {
        currentPassword: tempPassword,
        newPassword: finalPassword,
        confirmPassword: "DifferentPassword#1",
      }),
    ).rejects.toThrow(ValidationError);

    // 7. Valid password change clears mustChangePassword, keeps current session valid, and stores PBKDF2 hash
    const updatedActor = await changeOwnPassword(conn.db, allowedPendingActor, {
      currentPassword: tempPassword,
      newPassword: finalPassword,
      confirmPassword: finalPassword,
    });
    expect(updatedActor.mustChangePassword).toBe(false);

    // Stored hash must verify new password and reject temp password (never plaintext)
    const [credAccount] = await conn.db
      .select()
      .from(authAccounts)
      .where(eq(authAccounts.userId, DEV_SEED_IDS.panitiaActiveUserId))
      .limit(1);
    expect(credAccount?.password).toBeTruthy();
    expect(credAccount?.password).not.toBe(finalPassword);
    await expect(verifyPassword(finalPassword, credAccount?.password ?? "")).resolves.toBe(true);
    await expect(verifyPassword(tempPassword, credAccount?.password ?? "")).resolves.toBe(false);

    // Active session now passes regular server-side authorization without re-login
    const unlockedActor = await requireAuthenticatedActor(
      conn.db,
      TEST_ENV,
      tempHeaders,
      "session:read",
      { includeTanStackCookies: false },
    );
    expect(unlockedActor.mustChangePassword).toBe(false);

    // Audit log must never contain finalPassword in plaintext
    const allLogs = await conn.db.select().from(auditLogs);
    expect(JSON.stringify(allLogs)).not.toContain(finalPassword);

    // Sign out still works cleanly
    const signOutRes = await auth.api.signOut({
      headers: tempHeaders,
      asResponse: true,
    });
    expect(signOutRes.status).toBe(200);
    await expect(
      getAuthenticatedActor(conn.db, TEST_ENV, tempHeaders, { includeTanStackCookies: false }),
    ).resolves.toBeNull();
  });
});
