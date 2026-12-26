import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEV_SEED_CREDENTIALS, DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { getClosingRollCall, updateAttendanceStatus } from "@/modules/attendance/server";
import { listAuditLogs } from "@/modules/audit/server";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import { createAuth, getAuthenticatedActor } from "@/modules/auth-access/server";
import { getParticipantProfilePageData, listParticipants } from "@/modules/participants/server";
import {
  getAdminDashboard,
  getAttendanceAnalytics,
  getMonthlyRecap,
} from "@/modules/reports/server";
import { getSessionDetail } from "@/modules/sessions/server";

const ADMIN: AuthenticatedActor = {
  id: DEV_SEED_IDS.adminUserId,
  fullName: "Admin GENSUS",
  email: "admin@gensus.local",
  username: "admin",
  role: "admin",
  accountStatus: "active",
  mustChangePassword: false,
};

const TEST_ENV = {
  appEnv: "test" as const,
  betterAuthSecret: "test-secret-for-vitest-at-least-32-characters-long",
  betterAuthUrl: "http://localhost:3000",
};

describe("Performance baseline & query budget regression guard", () => {
  let conn: TestDatabaseConnection;
  let queryCount = 0;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);

    // Instrument PGLite query calls to count exact SQL round trips
    const originalQuery = conn.client.query.bind(conn.client);
    queryCount = 0;
    conn.client.query = ((...args: Parameters<typeof originalQuery>) => {
      queryCount += 1;
      return originalQuery(...args);
    }) as typeof conn.client.query;
  });

  afterEach(async () => {
    await conn.close();
  });

  it("enforces tight SQL query budgets on hot paths", async () => {
    // 1. Auth session resolution budget (must be <= 1 SQL query!)
    const auth = createAuth(conn.db, TEST_ENV, { includeTanStackCookies: false });
    const signIn = await auth.api.signInUsername({
      body: {
        username: DEV_SEED_CREDENTIALS.admin.username,
        password: DEV_SEED_CREDENTIALS.admin.password,
      },
      asResponse: true,
    });
    const headers = new Headers({ cookie: signIn.headers.get("set-cookie") ?? "" });

    queryCount = 0;
    const actor = await getAuthenticatedActor(conn.db, TEST_ENV, headers, {
      includeTanStackCookies: false,
    });
    const authQueries = queryCount;
    expect(actor?.role).toBe("admin");

    // 2. Admin Dashboard query count
    queryCount = 0;
    await getAdminDashboard(conn.db, ADMIN, new Date("2026-12-19T12:00:00.000Z"));
    const dashboardQueries = queryCount;

    // 3. List Participants query count
    queryCount = 0;
    await listParticipants(conn.db, ADMIN, { page: 1, pageSize: 20 });
    const participantsQueries = queryCount;

    // 4. Session Detail + Roll Call query count
    queryCount = 0;
    await getSessionDetail(conn.db, ADMIN, DEV_SEED_IDS.sessions.ongoing);
    await getClosingRollCall(conn.db, ADMIN, DEV_SEED_IDS.sessions.ongoing);
    const sessionDetailQueries = queryCount;

    // 5. Attendance update query count
    queryCount = 0;
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: DEV_SEED_IDS.sessions.ongoing,
      participantUuid: DEV_SEED_IDS.participants.p4,
      attendanceStatus: "present",
    });
    const attendanceUpdateQueries = queryCount;

    // 6. Monthly Recap query count
    queryCount = 0;
    await getMonthlyRecap(conn.db, ADMIN, { month: 12, year: 2026 });
    const recapQueries = queryCount;

    // 7. Audit Log list query count (parallel COUNT + SELECT)
    queryCount = 0;
    await listAuditLogs(conn.db, ADMIN, { page: 1, pageSize: 100 });
    const auditQueries = queryCount;

    // 8. Participant Profile page query count (participant + completed history + switcher)
    queryCount = 0;
    await getParticipantProfilePageData(conn.db, ADMIN, DEV_SEED_IDS.participants.p1);
    const participantProfileQueries = queryCount;

    // 9. Attendance Analytics query count (all-time + filtered with period comparison, village & participant stats)
    queryCount = 0;
    await getAttendanceAnalytics(conn.db, ADMIN);
    const analyticsQueries = queryCount;

    queryCount = 0;
    await getAttendanceAnalytics(conn.db, ADMIN, {
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
      village: "Desa Utara",
      batch: 1,
      participantStatus: "active",
    });
    const analyticsFilteredQueries = queryCount;

    // Regression budgets: fail if hot paths re-introduce N+1 or duplicate SQL round trips.
    expect(authQueries).toBeLessThanOrEqual(1);
    expect(dashboardQueries).toBeLessThanOrEqual(6);
    expect(participantsQueries).toBeLessThanOrEqual(4);
    expect(sessionDetailQueries).toBeLessThanOrEqual(5);
    // BEGIN + 1 joined SELECT + 1 UPDATE + 1 audit INSERT + COMMIT = 5 queries
    expect(attendanceUpdateQueries).toBeLessThanOrEqual(5);
    expect(recapQueries).toBeLessThanOrEqual(4);
    expect(auditQueries).toBeLessThanOrEqual(2);
    expect(participantProfileQueries).toBeLessThanOrEqual(3);
    expect(analyticsQueries).toBeLessThanOrEqual(4);
    expect(analyticsFilteredQueries).toBeLessThanOrEqual(4);
  });
});
