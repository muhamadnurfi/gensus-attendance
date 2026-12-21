import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ValidationError } from "@/lib/errors";
import { createAuth, requireAuthenticatedActor } from "@/modules/auth-access/server";
import { bootstrapInitialAdmin } from "./bootstrap-admin";
import { auditLogs, authUsers } from "./schema";
import { createTestDb, type TestDatabaseConnection } from "./test-db";

const TEST_ENV = {
  appEnv: "test" as const,
  betterAuthSecret: "test-secret-for-vitest-at-least-32-characters-long",
  betterAuthUrl: "http://localhost:3000",
};

describe("Stage 10 — Safe Production Admin Bootstrap", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
  });

  afterEach(async () => {
    await conn.close();
  });

  it("creates initial active Admin on empty database, writes system Audit Log, and authenticates via Better Auth", async () => {
    const result = await bootstrapInitialAdmin(conn.db, {
      fullName: "Admin Utama GENSUS",
      email: "admin@gensus.org",
      username: "admin.utama",
      password: "GensusProd#2026Strong!",
    });

    expect(result.status).toBe("created");
    if (result.status !== "created") return;

    expect(result.admin.email).toBe("admin@gensus.org");
    expect(result.admin.username).toBe("admin.utama");
    expect(result.admin.role).toBe("admin");

    // Verify Better Auth can authenticate the bootstrapped Admin via username
    const auth = createAuth(conn.db, TEST_ENV, { includeTanStackCookies: false });
    const signInResponse = await auth.api.signInUsername({
      body: {
        username: "admin.utama",
        password: "GensusProd#2026Strong!",
      },
      asResponse: true,
    });
    expect(signInResponse.status).toBe(200);

    const headers = new Headers({ cookie: signInResponse.headers.get("set-cookie") ?? "" });
    const actor = await requireAuthenticatedActor(conn.db, TEST_ENV, headers, "audit:read", {
      includeTanStackCookies: false,
    });
    expect(actor.role).toBe("admin");
    expect(actor.email).toBe("admin@gensus.org");

    // Verify both bootstrap (COMMITTEE_CREATE by system) and login (LOGIN_SUCCESS) audit entries exist
    const logs = await conn.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.targetId, result.admin.id));
    const bootstrapLog = logs.find((l) => l.action === "COMMITTEE_CREATE");
    expect(bootstrapLog).toBeDefined();
    expect(bootstrapLog?.actorRole).toBe("system");
    expect(logs.some((l) => l.action === "LOGIN_SUCCESS")).toBe(true);
  });

  it("rejects weak passwords that fail production complexity requirements", async () => {
    await expect(
      bootstrapInitialAdmin(conn.db, {
        fullName: "Admin Lemah",
        email: "weak@gensus.org",
        username: "weakadmin",
        password: "password123", // < 12 chars, no uppercase, no symbol
      }),
    ).rejects.toThrow(ValidationError);

    const users = await conn.db.select().from(authUsers);
    expect(users.length).toBe(0);
  });

  it("is idempotent and refuses to overwrite or duplicate when an active Admin already exists", async () => {
    const first = await bootstrapInitialAdmin(conn.db, {
      fullName: "Admin Pertama",
      email: "first@gensus.org",
      username: "admin1",
      password: "GensusProd#2026First!",
    });
    expect(first.status).toBe("created");

    const second = await bootstrapInitialAdmin(conn.db, {
      fullName: "Admin Pengambil Alih",
      email: "attacker@gensus.org",
      username: "attacker",
      password: "GensusProd#2026Second!",
    });
    expect(second).toEqual({
      status: "already_initialized",
      existingAdminCount: 1,
    });

    const users = await conn.db.select().from(authUsers);
    expect(users.length).toBe(1);
    expect(users[0]?.email).toBe("first@gensus.org");
  });
});
