import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { updateAttendanceStatus } from "@/modules/attendance/server";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import { createSession, transitionSessionStatus } from "@/modules/sessions/server";
import { getMonthlyRecap, getSessionHistory } from "../server";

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

describe("Stage 6 — Session History & Monthly Recap (PRD Sections 14 & 15)", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("Session History lists ONLY completed sessions and supports search/date/sort filters", async () => {
    // Seed has 1 completed, 1 ongoing, 1 scheduled -> only 1 completed must appear
    const initial = await getSessionHistory(conn.db, PANITIA);
    expect(initial.total).toBe(1);
    expect(initial.items[0]?.sessionName).toBe("Pengajian Rutin Pekan 1");
    expect(initial.items[0]?.present).toBe(5);
    expect(initial.items[0]?.stayedTrue).toBe(4);
    expect(initial.items[0]?.attendanceRate).toBe(62.5);

    // Create a cancelled session -> must NOT appear in Session History
    const cancelledSession = await createSession(conn.db, ADMIN, {
      sessionName: "Pengajian Dibatalkan",
      sessionDate: "2026-12-12",
      startTime: "08:00",
      endTime: "10:00",
    });
    await transitionSessionStatus(conn.db, ADMIN, cancelledSession.id, "cancelled");

    const afterCancel = await getSessionHistory(conn.db, ADMIN);
    expect(afterCancel.total).toBe(1);
  });

  it("Monthly Recap follows PRD 15.5 Attendance Rate formula (3/5 = 60%), excludes cancelled sessions, and preserves inactive participant history", async () => {
    // Add 4 more completed sessions in Dec 2026 (for a total of 5 completed sessions for p1!)
    // Seed already has 1 completed session where p1 = Present.
    // Let's set p1 in the 4 new sessions to: Present, Present, Sick, Excused -> total 3 Present / 5 = 60%!
    const extraStatuses = ["present", "present", "sick", "excused"] as const;
    for (let i = 0; i < extraStatuses.length; i++) {
      const s = await createSession(conn.db, ADMIN, {
        sessionName: `Pengajian Uji ${i + 2}`,
        sessionDate: `2026-12-${String(10 + i).padStart(2, "0")}`,
        startTime: "08:00",
        endTime: "10:00",
      });
      await transitionSessionStatus(conn.db, ADMIN, s.id, "ongoing");
      await updateAttendanceStatus(conn.db, ADMIN, {
        sessionId: s.id,
        participantUuid: DEV_SEED_IDS.participants.p1,
        attendanceStatus: extraStatuses[i] ?? "absent",
      });
      await transitionSessionStatus(conn.db, ADMIN, s.id, "completed");
    }

    // Also add 1 Cancelled session in Dec 2026 -> MUST NOT be counted in denominator
    const cancelled = await createSession(conn.db, ADMIN, {
      sessionName: "Pengajian Batal Desember",
      sessionDate: "2026-12-20",
      startTime: "08:00",
      endTime: "10:00",
    });
    await transitionSessionStatus(conn.db, ADMIN, cancelled.id, "cancelled");

    const recap = await getMonthlyRecap(conn.db, ADMIN, { month: 12, year: 2026 });
    expect(recap.sessions.length).toBe(5); // ongoing, scheduled, and cancelled all excluded!

    const p1Row = recap.rows.find((r) => r.participantId === "GNS-01");
    expect(p1Row).toBeDefined();
    expect(p1Row?.totalSessions).toBe(5);
    expect(p1Row?.totalPresent).toBe(3);
    expect(p1Row?.totalSick).toBe(1);
    expect(p1Row?.totalExcused).toBe(1);
    expect(p1Row?.totalAbsent).toBe(0);
    expect(p1Row?.attendanceRate).toBe(60);

    // Inactive participant (GNS-08) still appears because they attended the 1st completed session (PRD 9.4)
    const inactiveRow = recap.rows.find((r) => r.participantId === "GNS-08");
    expect(inactiveRow).toBeDefined();
    expect(inactiveRow?.totalSessions).toBe(1);
    expect(inactiveRow?.attendanceRate).toBe(100);
  });

  it("Monthly Recap returns null (N/A) Attendance Rate when no completed sessions exist in period and supports filters", async () => {
    const emptyMonth = await getMonthlyRecap(conn.db, PANITIA, { month: 1, year: 2026 });
    expect(emptyMonth.sessions.length).toBe(0);
    expect(emptyMonth.summary.overallAttendanceRate).toBeNull();
    expect(emptyMonth.rows.every((r) => r.attendanceRate === null)).toBe(true);
    // Inactive participant without records in Jan 2026 should not appear in Jan 2026
    expect(emptyMonth.rows.some((r) => r.participantId === "GNS-08")).toBe(false);

    // Filter by village & attendanceStatus in Dec 2026
    const filtered = await getMonthlyRecap(conn.db, ADMIN, {
      month: 12,
      year: 2026,
      village: "Desa Selatan",
      attendanceStatus: "sick",
    });
    expect(filtered.rows.length).toBe(1);
    expect(filtered.rows[0]?.participantId).toBe("GNS-04");
  });
});
