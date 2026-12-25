import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { attendance } from "@/lib/db/schema";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { ValidationError } from "@/lib/errors";
import {
  buildActiveFilterLabel,
  buildDailyReportCsv,
  buildDailyReportFileSlug,
  buildDailyReportFlatRows,
} from "@/lib/export/daily-report-export";
import { updateAttendanceStatus, updateStayedUntilEnd } from "@/modules/attendance/server";
import { type AuthenticatedActor, hasPermission } from "@/modules/auth-access/permissions";
import { createSession, transitionSessionStatus } from "@/modules/sessions/server";
import {
  filterDailyReportResult,
  formatDailyAttendanceStatusLabel,
  formatDailyStayedLabel,
} from "../metrics";
import { getDailyReport, getMonthlyRecap } from "../server";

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

describe("Laporan Harian — Daily Report query, filters, statistics, RBAC, and exports", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("loads all 4 statuses (Present, Excused, Sick, Absent), Stayed Until the End states, and treats enrolled rows without attendance as default Absent", async () => {
    // Delete p4's attendance row on completed session (2026-12-06) while keeping p4 enrolled in session_participants
    await conn.db
      .delete(attendance)
      .where(
        and(
          eq(attendance.sessionId, DEV_SEED_IDS.sessions.completed),
          eq(attendance.participantId, DEV_SEED_IDS.participants.p4),
        ),
      );

    // Completed session (2026-12-06) now has 8 enrolled participants:
    // p1 Present (true), p2 Present (true), p3 Present (false), p4 virtual Absent,
    // p5 Excused, p6 explicit Absent, p7 Present (true), p8Inactive Present (true)
    // Let's also change p2 to Present + null stayedUntilEnd? Actually let's change p7 to Sick so all 4 statuses exist!
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: DEV_SEED_IDS.sessions.completed,
      participantUuid: DEV_SEED_IDS.participants.p7,
      attendanceStatus: "sick",
    });

    const report = await getDailyReport(conn.db, ADMIN, { date: "2026-12-06" });
    expect(report.date).toBe("2026-12-06");
    expect(report.selectedSession?.id).toBe(DEV_SEED_IDS.sessions.completed);
    expect(report.rows.length).toBe(8);

    expect(report.summary).toEqual({
      totalParticipants: 8,
      present: 4, // p1, p2, p3, p8Inactive
      excused: 1, // p5
      sick: 1, // p7
      absent: 2, // p6 explicit + p4 virtual Absent
      stayedTrue: 3, // p1, p2, p8Inactive
      stayedFalse: 1, // p3
      stayedUnconfirmed: 0,
      attendanceRate: 50, // 4 / 8 = 50%
    });

    // Virtual-Absent p4 is included without fake DB rows
    const p4Row = report.rows.find((r) => r.participantUuid === DEV_SEED_IDS.participants.p4);
    expect(p4Row).toMatchObject({
      attendanceStatus: "absent",
      stayedUntilEnd: null,
      recordedAt: null,
    });

    // Stayed Until the End formatting labels
    expect(formatDailyStayedLabel("present", true)).toBe("Ya");
    expect(formatDailyStayedLabel("present", false)).toBe("Tidak");
    expect(formatDailyStayedLabel("present", null)).toBe("Belum Dikonfirmasi");
    expect(formatDailyStayedLabel("excused", null)).toBe("—");
    expect(formatDailyStayedLabel("sick", null)).toBe("—");
    expect(formatDailyStayedLabel("absent", null)).toBe("—");

    // Consistency with Monthly Recap for December 2026 (single completed session = 2026-12-06)
    const recap = await getMonthlyRecap(conn.db, ADMIN, { month: 12, year: 2026 });
    expect(recap.summary.totalPresent).toBe(report.summary.present);
    expect(recap.summary.totalExcused).toBe(report.summary.excused);
    expect(recap.summary.totalSick).toBe(report.summary.sick);
    expect(recap.summary.totalAbsent).toBe(report.summary.absent);
    expect(recap.summary.overallAttendanceRate).toBe(report.summary.attendanceRate);
  });

  it("supports multiple sessions on the same date, excludes cancelled sessions, handles empty dates, and validates date format", async () => {
    // Create 2 active sessions + 1 cancelled session on 2026-12-22
    const morning = await createSession(conn.db, ADMIN, {
      sessionName: "Kajian Pagi",
      sessionDate: "2026-12-22",
      startTime: "08:00",
      endTime: "10:00",
    });
    const afternoon = await createSession(conn.db, ADMIN, {
      sessionName: "Kajian Sore",
      sessionDate: "2026-12-22",
      startTime: "15:00",
      endTime: "17:00",
    });
    const cancelled = await createSession(conn.db, ADMIN, {
      sessionName: "Kajian Batal",
      sessionDate: "2026-12-22",
      startTime: "19:00",
      endTime: "21:00",
    });
    await transitionSessionStatus(conn.db, ADMIN, cancelled.id, "cancelled");

    // Mark different statuses on morning vs afternoon
    await transitionSessionStatus(conn.db, ADMIN, morning.id, "ongoing");
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: morning.id,
      participantUuid: DEV_SEED_IDS.participants.p1,
      attendanceStatus: "present",
    });
    await updateStayedUntilEnd(conn.db, ADMIN, {
      sessionId: morning.id,
      participantUuid: DEV_SEED_IDS.participants.p1,
      stayedUntilEnd: true,
    });

    await transitionSessionStatus(conn.db, ADMIN, afternoon.id, "ongoing");
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: afternoon.id,
      participantUuid: DEV_SEED_IDS.participants.p1,
      attendanceStatus: "excused",
    });
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: afternoon.id,
      participantUuid: DEV_SEED_IDS.participants.p2,
      attendanceStatus: "present",
    });
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: afternoon.id,
      participantUuid: DEV_SEED_IDS.participants.p3,
      attendanceStatus: "present",
    });

    // Query date -> lists BOTH non-cancelled sessions in chronological order, defaults to first (Kajian Pagi)
    const morningReport = await getDailyReport(conn.db, ADMIN, { date: "2026-12-22" });
    expect(morningReport.sessionsOnDate.map((s) => s.sessionName)).toEqual([
      "Kajian Pagi",
      "Kajian Sore",
    ]);
    expect(morningReport.selectedSession?.id).toBe(morning.id);
    expect(morningReport.summary.totalParticipants).toBe(7); // 7 active participants (excludes p8Inactive)
    expect(morningReport.summary.present).toBe(1);
    expect(morningReport.summary.stayedTrue).toBe(1);

    // Switch to Kajian Sore via sessionId
    const afternoonReport = await getDailyReport(conn.db, ADMIN, {
      date: "2026-12-22",
      sessionId: afternoon.id,
    });
    expect(afternoonReport.selectedSession?.id).toBe(afternoon.id);
    expect(afternoonReport.summary.present).toBe(2);
    expect(afternoonReport.summary.excused).toBe(1);
    expect(afternoonReport.summary.absent).toBe(4);
    expect(afternoonReport.summary.stayedUnconfirmed).toBe(2);

    // Empty date with no sessions returns clean empty state & null attendanceRate
    const emptyReport = await getDailyReport(conn.db, ADMIN, { date: "2026-01-01" });
    expect(emptyReport.selectedSession).toBeNull();
    expect(emptyReport.sessionsOnDate).toEqual([]);
    expect(emptyReport.rows).toEqual([]);
    expect(emptyReport.summary.attendanceRate).toBeNull();

    // Invalid date format throws ValidationError
    await expect(getDailyReport(conn.db, ADMIN, { date: "22-12-2026" })).rejects.toThrow(
      ValidationError,
    );
  });

  it("allows both Admin and Panitia to view Daily Report while preserving Admin-only export RBAC", async () => {
    const [adminView, panitiaView] = await Promise.all([
      getDailyReport(conn.db, ADMIN, { date: "2026-12-06" }),
      getDailyReport(conn.db, PANITIA, { date: "2026-12-06" }),
    ]);

    expect(adminView.rows.length).toBe(8);
    expect(panitiaView.rows.length).toBe(8);
    expect(panitiaView.summary).toEqual(adminView.summary);

    // RBAC matrix remains intact: Admin exports, Panitia read-only
    expect(hasPermission(ADMIN.role, "report:export")).toBe(true);
    expect(hasPermission(PANITIA.role, "report:export")).toBe(false);
  });

  it("applies active filters consistently across KPIs, flat export rows, and RFC-4180 CSV output", async () => {
    const base = await getDailyReport(conn.db, ADMIN, { date: "2026-12-06" });

    // Full export includes all 4 status labels (Present, Excused (Izin), Sick (Sakit), Absent)
    const allFlatRows = buildDailyReportFlatRows(base);
    expect(allFlatRows.length).toBe(8);
    expect(new Set(allFlatRows.map((r) => r.attendanceStatus))).toEqual(
      new Set([
        formatDailyAttendanceStatusLabel("present"),
        formatDailyAttendanceStatusLabel("excused"),
        formatDailyAttendanceStatusLabel("sick"),
        formatDailyAttendanceStatusLabel("absent"),
      ]),
    );

    // Filter to Excused (Izin) -> KPIs & CSV reflect ONLY active filter!
    const activeFilters = { attendanceStatus: "excused" as const };
    const filtered = filterDailyReportResult(base, activeFilters);
    expect(filtered.rows.length).toBe(1);
    expect(filtered.summary).toEqual({
      totalParticipants: 1,
      present: 0,
      excused: 1,
      sick: 0,
      absent: 0,
      stayedTrue: 0,
      stayedFalse: 0,
      stayedUnconfirmed: 0,
      attendanceRate: 0,
    });

    expect(buildActiveFilterLabel(activeFilters)).toBe("Status: Excused (Izin)");
    expect(buildDailyReportFileSlug(filtered)).toBe(
      "gensus-laporan-harian-2026-12-06-pengajian-rutin-pekan-1",
    );

    const csv = buildDailyReportCsv(filtered, activeFilters);
    expect(csv.startsWith("\uFEFF")).toBe(true); // UTF-8 BOM for Excel
    expect(csv).toContain("Laporan Harian Kehadiran GENSUS");
    expect(csv).toContain("06-12-2026");
    expect(csv).toContain("Status: Excused (Izin)");
    expect(csv).toContain("Excused (Izin)");
    expect(csv).toContain("Rizki Pratama"); // p5 (Excused)
    expect(csv).not.toContain("Ahmad Fauzi"); // p1 (Present) excluded by filter!
  });
});
