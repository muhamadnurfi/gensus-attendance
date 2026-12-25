import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { ForbiddenError } from "@/lib/errors";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import { calculateAttendanceRate, formatAttendanceRate } from "../metrics";
import { getAdminDashboard, getPanitiaDashboard } from "../server";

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

describe("Attendance Rate formula (PRD 5.9 & 15.5)", () => {
  it("computes Present / CompletedSessions * 100% and returns N/A when denominator is 0", () => {
    expect(calculateAttendanceRate(3, 5)).toBe(60);
    expect(formatAttendanceRate(60)).toBe("60%");
    expect(calculateAttendanceRate(0, 0)).toBeNull();
    expect(formatAttendanceRate(null)).toBe("N/A");
    expect(calculateAttendanceRate(2, 3)).toBe(66.7);
    expect(formatAttendanceRate(66.7)).toBe("66.7%");
  });
});

describe("reports dashboard queries", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("returns live Admin Dashboard metrics and blocks Panitia from Admin Dashboard", async () => {
    const fixedNow = new Date("2026-12-19T12:00:00.000Z");
    const data = await getAdminDashboard(conn.db, ADMIN, fixedNow);

    expect(data.totals).toEqual({
      participants: 8,
      activeParticipants: 7,
      committees: 2,
      sessions: 3,
    });
    // Completed seed session in Dec 2026 has 5 Present, 1 Sick, 1 Excused, 1 Absent (5/8 = 62.5%)
    expect(data.currentPeriod.completedSessions).toBe(1);
    expect(data.currentPeriod.present).toBe(5);
    expect(data.currentPeriod.sick).toBe(1);
    expect(data.currentPeriod.excused).toBe(1);
    expect(data.currentPeriod.absent).toBe(1);
    expect(data.currentPeriod.attendanceRate).toBe(62.5);
    expect(data.ongoingSession?.sessionName).toBe("Pengajian Rutin Pekan 3");
    expect(data.monthlyChart.length).toBe(6);

    await expect(getAdminDashboard(conn.db, PANITIA, fixedNow)).rejects.toThrow(ForbiddenError);
  });

  it("returns Panitia Dashboard with ongoing session summary and interim attendance rate", async () => {
    const data = await getPanitiaDashboard(conn.db, PANITIA);

    expect(data.activeSession?.sessionName).toBe("Pengajian Rutin Pekan 3");
    expect(data.activeSession?.totalParticipants).toBe(7);
    expect(data.activeSession?.present).toBe(3);
    expect(data.activeSession?.absent).toBe(4);
    expect(data.upcomingSession?.sessionName).toBe("Pengajian Akhir Tahun");
    expect(data.recentActivity.length).toBeGreaterThan(0);
  });
});
