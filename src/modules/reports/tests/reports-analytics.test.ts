import { and, count, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { attendance, participants, sessionParticipants } from "@/lib/db/schema";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { ValidationError } from "@/lib/errors";
import {
  buildAnalyticsCsv,
  buildAnalyticsExcelSheets,
  buildAnalyticsExportPayload,
  buildAnalyticsFileSlug,
  buildAnalyticsFilterSummary,
} from "@/lib/export/analytics-export";
import { updateAttendanceStatus, updateStayedUntilEnd } from "@/modules/attendance/server";
import { type AuthenticatedActor, hasPermission } from "@/modules/auth-access/permissions";
import { createSession, transitionSessionStatus } from "@/modules/sessions/server";
import {
  aggregateAnalyticsOverview,
  aggregateParticipantAnalytics,
  aggregateVillageAnalytics,
  buildContiguousMonthKeys,
  computePeriodComparison,
  formatRateDelta,
  normalizeClassificationLabel,
  resolveComparisonPeriods,
  UNCLASSIFIED_FILTER_VALUE,
  UNCLASSIFIED_LABEL,
} from "../metrics";
import {
  getAttendanceAnalytics,
  getDailyReport,
  getMonthlyRecap,
  getSessionHistory,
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

describe("Stage 13B — Analytics pure helpers & aggregators", () => {
  it("normalizes blank/null classifications to Unclassified without fabricating values", () => {
    expect(normalizeClassificationLabel(null)).toBe(UNCLASSIFIED_LABEL);
    expect(normalizeClassificationLabel(undefined)).toBe(UNCLASSIFIED_LABEL);
    expect(normalizeClassificationLabel("")).toBe(UNCLASSIFIED_LABEL);
    expect(normalizeClassificationLabel("   ")).toBe(UNCLASSIFIED_LABEL);
    expect(normalizeClassificationLabel("  Jatirasa  ")).toBe("Jatirasa");
  });

  it("generates contiguous month keys cleanly and respects span limits", () => {
    expect(buildContiguousMonthKeys("2026-10", "2026-12")).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    expect(buildContiguousMonthKeys("2026-11", "2027-02")).toEqual([
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
    expect(buildContiguousMonthKeys("2026-12", "2026-10")).toBeNull();
    expect(buildContiguousMonthKeys("2020-01", "2026-12")).toBeNull();
  });

  it("aggregates KPIs, separates Closing Roll Call, and fills empty intermediate months with N/A", () => {
    const empty = aggregateAnalyticsOverview([], []);
    expect(empty.summary).toEqual({
      completedSessions: 0,
      uniqueParticipants: 0,
      totalRecords: 0,
      present: 0,
      excused: 0,
      sick: 0,
      absent: 0,
      attendanceRate: null,
      closingRollCall: {
        stayedUntilEnd: 0,
        leftEarly: 0,
        unconfirmed: 0,
      },
    });
    expect(empty.monthlyTrends).toEqual([]);

    const result = aggregateAnalyticsOverview(
      [
        { id: "s1", sessionDate: "2026-10-04" },
        { id: "s2", sessionDate: "2026-12-06" },
      ],
      [
        {
          sessionId: "s1",
          sessionDate: "2026-10-04",
          participantUuid: "p1",
          attendanceStatus: "present",
          stayedUntilEnd: true,
        },
        {
          sessionId: "s1",
          sessionDate: "2026-10-04",
          participantUuid: "p2",
          attendanceStatus: "excused",
          stayedUntilEnd: null,
        },
        {
          sessionId: "s2",
          sessionDate: "2026-12-06",
          participantUuid: "p1",
          attendanceStatus: "present",
          stayedUntilEnd: false,
        },
        {
          sessionId: "s2",
          sessionDate: "2026-12-06",
          participantUuid: "p2",
          attendanceStatus: "sick",
          stayedUntilEnd: null,
        },
        {
          sessionId: "s2",
          sessionDate: "2026-12-06",
          participantUuid: "p3",
          attendanceStatus: "absent",
          stayedUntilEnd: null,
        },
      ],
    );

    // 2 Present out of 5 total records = 40%; Excused & Sick are NOT Present; Roll Call stays separate.
    expect(result.summary).toEqual({
      completedSessions: 2,
      uniqueParticipants: 3,
      totalRecords: 5,
      present: 2,
      excused: 1,
      sick: 1,
      absent: 1,
      attendanceRate: 40,
      closingRollCall: {
        stayedUntilEnd: 1,
        leftEarly: 1,
        unconfirmed: 0,
      },
    });

    // Contiguous months: Oct 2026 (50%), Nov 2026 (0 sessions -> N/A), Dec 2026 (33.3%)
    expect(result.monthlyTrends.map((m) => m.monthKey)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(result.monthlyTrends[0]?.attendanceRate).toBe(50);
    expect(result.monthlyTrends[1]?.completedSessions).toBe(0);
    expect(result.monthlyTrends[1]?.attendanceRate).toBeNull();
    expect(result.monthlyTrends[2]?.attendanceRate).toBe(33.3);
  });
});

describe("Stage 13B — Attendance Analytics integration, business rules & cross-report consistency", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("counts ONLY Completed sessions, derives virtual Absent without fake rows, and reflects Admin corrections", async () => {
    // Add a Cancelled session -> must be strictly excluded
    const cancelled = await createSession(conn.db, ADMIN, {
      sessionName: "Sesi Dibatalkan Analytics",
      sessionDate: "2026-12-10",
      startTime: "08:00",
      endTime: "10:00",
    });
    await transitionSessionStatus(conn.db, ADMIN, cancelled.id, "cancelled");

    // Delete p4's attendance row on completed session (2026-12-06) while keeping p4 enrolled in session_participants
    await conn.db
      .delete(attendance)
      .where(
        and(
          eq(attendance.sessionId, DEV_SEED_IDS.sessions.completed),
          eq(attendance.participantId, DEV_SEED_IDS.participants.p4),
        ),
      );

    // Admin post-completion correction: change p6 from absent -> excused, and p1 stayedUntilEnd -> null
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: DEV_SEED_IDS.sessions.completed,
      participantUuid: DEV_SEED_IDS.participants.p6,
      attendanceStatus: "excused",
    });
    await updateStayedUntilEnd(conn.db, ADMIN, {
      sessionId: DEV_SEED_IDS.sessions.completed,
      participantUuid: DEV_SEED_IDS.participants.p1,
      stayedUntilEnd: null,
    });

    const [attendanceCountBefore] = await conn.db.select({ value: count() }).from(attendance);

    const analytics = await getAttendanceAnalytics(conn.db, ADMIN);

    const [attendanceCountAfter] = await conn.db.select({ value: count() }).from(attendance);
    // Strictly read-only: NEVER creates fake attendance rows
    expect(attendanceCountAfter?.value).toBe(attendanceCountBefore?.value);

    // Seed has 1 completed (2026-12-06, 8 enrolled), 1 ongoing, 1 scheduled, + 1 cancelled -> ONLY 1 completed counts!
    // p1 Present(null), p2 Present(true), p3 Present(false), p4 virtual Absent, p5 Excused, p6 Excused, p7 Present(true), p8Inactive Present(true)
    expect(analytics.summary).toEqual({
      completedSessions: 1,
      uniqueParticipants: 8,
      totalRecords: 8,
      present: 5,
      excused: 2,
      sick: 0,
      absent: 1, // p4 virtual Absent
      attendanceRate: 62.5,
      closingRollCall: {
        stayedUntilEnd: 3, // p2, p7, p8Inactive
        leftEarly: 1, // p3
        unconfirmed: 1, // p1
      },
    });
    expect(analytics.monthlyTrends).toHaveLength(1);
    expect(analytics.monthlyTrends[0]?.monthKey).toBe("2026-12");

    // Verify 1-to-1 mathematical consistency with Monthly Recap, Session History, and Daily Report (completed session)
    const [recap, history, daily] = await Promise.all([
      getMonthlyRecap(conn.db, ADMIN, { month: 12, year: 2026 }),
      getSessionHistory(conn.db, ADMIN),
      getDailyReport(conn.db, ADMIN, { date: "2026-12-06" }),
    ]);

    expect(analytics.summary.completedSessions).toBe(recap.summary.completedSessionsCount);
    expect(analytics.summary.present).toBe(recap.summary.totalPresent);
    expect(analytics.summary.excused).toBe(recap.summary.totalExcused);
    expect(analytics.summary.sick).toBe(recap.summary.totalSick);
    expect(analytics.summary.absent).toBe(recap.summary.totalAbsent);
    expect(analytics.summary.attendanceRate).toBe(recap.summary.overallAttendanceRate);

    expect(history.total).toBe(analytics.summary.completedSessions);
    expect(history.items[0]?.present).toBe(analytics.summary.present);
    expect(history.items[0]?.attendanceRate).toBe(analytics.summary.attendanceRate);

    expect(daily.summary.present).toBe(analytics.summary.present);
    expect(daily.summary.excused).toBe(analytics.summary.excused);
    expect(daily.summary.sick).toBe(analytics.summary.sick);
    expect(daily.summary.absent).toBe(analytics.summary.absent);
    expect(daily.summary.attendanceRate).toBe(analytics.summary.attendanceRate);
  });

  it("computes multi-month trends, supports date-range filtering, allows Panitia read-only access, and validates invalid ranges", async () => {
    // Create a completed session in October 2026 (leaving November 2026 as a 0-session gap)
    const octSession = await createSession(conn.db, ADMIN, {
      sessionName: "Pengajian Oktober",
      sessionDate: "2026-10-11",
      startTime: "08:00",
      endTime: "10:00",
    });
    await transitionSessionStatus(conn.db, ADMIN, octSession.id, "ongoing");
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: octSession.id,
      participantUuid: DEV_SEED_IDS.participants.p1,
      attendanceStatus: "present",
    });
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: octSession.id,
      participantUuid: DEV_SEED_IDS.participants.p2,
      attendanceStatus: "sick",
    });
    await transitionSessionStatus(conn.db, ADMIN, octSession.id, "completed");

    // Both Admin & Panitia can read Analytics (report:read) with identical results
    const [adminResult, panitiaResult] = await Promise.all([
      getAttendanceAnalytics(conn.db, ADMIN, {
        dateFrom: "2026-10-01",
        dateTo: "2026-12-31",
      }),
      getAttendanceAnalytics(conn.db, PANITIA, {
        dateFrom: "2026-10-01",
        dateTo: "2026-12-31",
      }),
    ]);

    expect(panitiaResult).toEqual(adminResult);
    expect(adminResult.summary.completedSessions).toBe(2);
    expect(adminResult.monthlyTrends.map((m) => m.monthKey)).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
    ]);

    // October: 7 active enrolled -> 1 Present, 1 Sick, 5 Absent -> 1/7 = 14.3%
    expect(adminResult.monthlyTrends[0]).toMatchObject({
      monthKey: "2026-10",
      completedSessions: 1,
      present: 1,
      sick: 1,
      excused: 0,
      absent: 5,
      totalRecords: 7,
      attendanceRate: 14.3,
    });
    // November: 0 completed sessions -> N/A (null)
    expect(adminResult.monthlyTrends[1]).toMatchObject({
      monthKey: "2026-11",
      completedSessions: 0,
      totalRecords: 0,
      attendanceRate: null,
    });
    // December: 8 enrolled -> 5 Present, 1 Sick, 1 Excused, 1 Absent -> 62.5%
    expect(adminResult.monthlyTrends[2]).toMatchObject({
      monthKey: "2026-12",
      completedSessions: 1,
      present: 5,
      sick: 1,
      excused: 1,
      absent: 1,
      totalRecords: 8,
      attendanceRate: 62.5,
    });

    // Period with zero completed sessions returns clean null attendanceRate
    const emptyRange = await getAttendanceAnalytics(conn.db, ADMIN, {
      dateFrom: "2026-01-01",
      dateTo: "2026-03-31",
    });
    expect(emptyRange.summary.completedSessions).toBe(0);
    expect(emptyRange.summary.attendanceRate).toBeNull();
    expect(emptyRange.monthlyTrends.map((m) => m.monthKey)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
    ]);

    // Validation errors on invalid date format or inverted range
    await expect(
      getAttendanceAnalytics(conn.db, ADMIN, { dateFrom: "01-12-2026" }),
    ).rejects.toThrow(ValidationError);
    await expect(
      getAttendanceAnalytics(conn.db, ADMIN, {
        dateFrom: "2026-12-31",
        dateTo: "2026-10-01",
      }),
    ).rejects.toThrow(ValidationError);
  });
});

describe("Stage 13C — Period Comparison, Village Analytics & Participant Ranking pure helpers", () => {
  it("resolves calendar-aligned, partial-day, all-time, and open-ended comparison windows cleanly", () => {
    // 1 full calendar month
    const dec = resolveComparisonPeriods("2026-12-01", "2026-12-31", "2026-12-06");
    expect(dec.mode).toBe("previous_period");
    expect(dec.current).toMatchObject({ dateFrom: "2026-12-01", dateTo: "2026-12-31" });
    expect(dec.previous).toMatchObject({ dateFrom: "2026-11-01", dateTo: "2026-11-30" });

    // 3 full calendar months (Q4 -> Q3)
    const q4 = resolveComparisonPeriods("2026-10-01", "2026-12-31", "2026-12-06");
    expect(q4.mode).toBe("previous_period");
    expect(q4.previous).toMatchObject({ dateFrom: "2026-07-01", dateTo: "2026-09-30" });

    // Year rollover (Jan 2026 -> Dec 2025)
    const jan = resolveComparisonPeriods("2026-01-01", "2026-01-31", "2026-01-15");
    expect(jan.previous).toMatchObject({ dateFrom: "2025-12-01", dateTo: "2025-12-31" });

    // Custom 7-day partial-month span -> immediately preceding 7 days
    const week = resolveComparisonPeriods("2026-12-06", "2026-12-12", "2026-12-12");
    expect(week.mode).toBe("previous_period");
    expect(week.previous).toMatchObject({ dateFrom: "2026-11-29", dateTo: "2026-12-05" });

    // All-time compares latest active calendar month vs previous month
    const allTime = resolveComparisonPeriods(null, null, "2026-12-06");
    expect(allTime.mode).toBe("latest_vs_previous_month");
    expect(allTime.current).toMatchObject({ dateFrom: "2026-12-01", dateTo: "2026-12-31" });
    expect(allTime.previous).toMatchObject({ dateFrom: "2026-11-01", dateTo: "2026-11-30" });

    // No completed sessions / open-ended -> unavailable
    expect(resolveComparisonPeriods(null, null, null).mode).toBe("unavailable");
    expect(resolveComparisonPeriods("2026-12-01", null, "2026-12-06").mode).toBe("unavailable");
  });

  it("computes percentage-point deltas and gracefully returns N/A on zero denominator", () => {
    const plan = resolveComparisonPeriods("2026-12-01", "2026-12-31", "2026-12-06");

    // Current: 3/4 = 75%, Previous: 2/4 = 50% -> +25 pp ("up")
    const up = computePeriodComparison(
      plan,
      [{ id: "s2", sessionDate: "2026-12-06" }],
      [
        { attendanceStatus: "present", stayedUntilEnd: true },
        { attendanceStatus: "present", stayedUntilEnd: true },
        { attendanceStatus: "present", stayedUntilEnd: false },
        { attendanceStatus: "absent", stayedUntilEnd: null },
      ],
      [{ id: "s1", sessionDate: "2026-11-08" }],
      [
        { attendanceStatus: "present", stayedUntilEnd: true },
        { attendanceStatus: "present", stayedUntilEnd: true },
        { attendanceStatus: "sick", stayedUntilEnd: null },
        { attendanceStatus: "excused", stayedUntilEnd: null },
      ],
    );
    expect(up.deltaPoints).toBe(25);
    expect(up.direction).toBe("up");
    expect(formatRateDelta(up.deltaPoints)).toBe("+25 pp");

    // Previous empty -> N/A without dividing by zero
    const missingPrev = computePeriodComparison(
      plan,
      [{ id: "s2", sessionDate: "2026-12-06" }],
      [{ attendanceStatus: "present", stayedUntilEnd: true }],
      [],
      [],
    );
    expect(missingPrev.current?.attendanceRate).toBe(100);
    expect(missingPrev.previous?.attendanceRate).toBeNull();
    expect(missingPrev.deltaPoints).toBeNull();
    expect(missingPrev.direction).toBe("na");
    expect(formatRateDelta(missingPrev.deltaPoints)).toBe("N/A");

    // Equal rates -> 0 pp ("flat")
    expect(formatRateDelta(0)).toBe("0 pp");
    expect(formatRateDelta(-12.5)).toBe("-12.5 pp");
  });

  it("aggregates Village stats with Unclassified bucket and deterministic participant ranking tie-breakers", () => {
    const rows = [
      // Desa A: p1 (2/2 = 100%), p2 (1/2 = 50%) -> Village 3/4 = 75%
      {
        sessionId: "s1",
        sessionDate: "2026-11-01",
        participantUuid: "p1",
        participantId: "GNS-01",
        fullName: "Ahmad",
        village: "  Desa A ",
        batch: 1,
        participantStatus: "active" as const,
        attendanceStatus: "present" as const,
        stayedUntilEnd: true,
      },
      {
        sessionId: "s2",
        sessionDate: "2026-12-01",
        participantUuid: "p1",
        participantId: "GNS-01",
        fullName: "Ahmad",
        village: "Desa A",
        batch: 1,
        participantStatus: "active" as const,
        attendanceStatus: "present" as const,
        stayedUntilEnd: false,
      },
      {
        sessionId: "s1",
        sessionDate: "2026-11-01",
        participantUuid: "p2",
        participantId: "GNS-02",
        fullName: "Budi",
        village: "Desa A",
        batch: 1,
        participantStatus: "active" as const,
        attendanceStatus: "present" as const,
        stayedUntilEnd: true,
      },
      {
        sessionId: "s2",
        sessionDate: "2026-12-01",
        participantUuid: "p2",
        participantId: "GNS-02",
        fullName: "Budi",
        village: "Desa A",
        batch: 1,
        participantStatus: "active" as const,
        attendanceStatus: "absent" as const,
        stayedUntilEnd: null,
      },
      // Blank village -> Tidak Terklasifikasi: p3 (1/1 = 100%), p4 (0/2 = 0%, 2 Absent)
      {
        sessionId: "s2",
        sessionDate: "2026-12-01",
        participantUuid: "p3",
        participantId: "GNS-03",
        fullName: "Citra",
        village: "   ",
        batch: 2,
        participantStatus: "active" as const,
        attendanceStatus: "present" as const,
        stayedUntilEnd: null,
      },
      {
        sessionId: "s1",
        sessionDate: "2026-11-01",
        participantUuid: "p4",
        participantId: "GNS-04",
        fullName: "Dina",
        village: "",
        batch: 2,
        participantStatus: "inactive" as const,
        attendanceStatus: "absent" as const,
        stayedUntilEnd: null,
      },
      {
        sessionId: "s2",
        sessionDate: "2026-12-01",
        participantUuid: "p4",
        participantId: "GNS-04",
        fullName: "Dina",
        village: null,
        batch: 2,
        participantStatus: "inactive" as const,
        attendanceStatus: "absent" as const,
        stayedUntilEnd: null,
      },
    ];

    const villages = aggregateVillageAnalytics(rows);
    expect(villages).toHaveLength(2);
    // Desa A (75%) ranks above Tidak Terklasifikasi (1/3 = 33.3%)
    expect(villages[0]).toMatchObject({
      village: "Desa A",
      filterValue: "Desa A",
      isUnclassified: false,
      uniqueParticipants: 2,
      present: 3,
      absent: 1,
      attendanceRate: 75,
      closingRollCall: { stayedUntilEnd: 2, leftEarly: 1, unconfirmed: 0 },
    });
    expect(villages[1]).toMatchObject({
      village: UNCLASSIFIED_LABEL,
      filterValue: UNCLASSIFIED_FILTER_VALUE,
      isUnclassified: true,
      uniqueParticipants: 2,
      present: 1,
      absent: 2,
      attendanceRate: 33.3,
      closingRollCall: { stayedUntilEnd: 0, leftEarly: 0, unconfirmed: 1 },
    });

    const participantStats = aggregateParticipantAnalytics(rows, 2);
    // Top tie-breaker: Ahmad (100%, 2 present) ranks above Citra (100%, 1 present)
    expect(participantStats.topPerformers.map((p) => p.participantId)).toEqual([
      "GNS-01",
      "GNS-03",
    ]);
    // Bottom tie-breaker: Dina (0%, 2 absent) first, then Budi (50%, 1 absent)
    expect(participantStats.needsAttention.map((p) => p.participantId)).toEqual([
      "GNS-04",
      "GNS-02",
    ]);
    // Inactive participant historical village normalized cleanly
    const dina = participantStats.all.find((p) => p.participantId === "GNS-04");
    expect(dina?.village).toBe(UNCLASSIFIED_LABEL);
    expect(dina?.participantStatus).toBe("inactive");
  });
});

describe("Stage 13C — Comparative, Village & Participant Analytics integration & filters", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("computes Period Comparison, Village / Desa stats (including Unclassified), Participant rankings, and respects Village/Batch/Status filters", async () => {
    // Add a completed session in November 2026 so December 2026 compares cleanly against November 2026
    const novSession = await createSession(conn.db, ADMIN, {
      sessionName: "Pengajian November",
      sessionDate: "2026-11-15",
      startTime: "08:00",
      endTime: "10:00",
    });
    await transitionSessionStatus(conn.db, ADMIN, novSession.id, "ongoing");
    // Mark 2 active participants Present in Nov (p1 & p2 in Desa Utara); remaining 5 active are Absent -> 2/7 = 28.6%
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: novSession.id,
      participantUuid: DEV_SEED_IDS.participants.p1,
      attendanceStatus: "present",
    });
    await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: novSession.id,
      participantUuid: DEV_SEED_IDS.participants.p2,
      attendanceStatus: "present",
    });
    await transitionSessionStatus(conn.db, ADMIN, novSession.id, "completed");

    // Add a Batch 2 historical participant with blank village enrolled in December completed session
    const unclassifiedId = "10000000-0000-4000-8000-000000000099";
    await conn.db.insert(participants).values({
      id: unclassifiedId,
      participantId: "GNS-99",
      fullName: "Peserta Historis Tanpa Desa",
      batch: 2,
      group: null,
      village: "",
      qrToken: "qr-dev-gns-0099-v1",
      status: "active",
    });
    await conn.db.insert(sessionParticipants).values({
      sessionId: DEV_SEED_IDS.sessions.completed,
      participantId: unclassifiedId,
    });
    // Leave attendance row missing -> must be counted as virtual Absent without writing fake rows

    // 1. December 2026 range -> compares against November 2026
    const decAnalytics = await getAttendanceAnalytics(conn.db, ADMIN, {
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
    });

    // Dec: 8 seeded + 1 unclassified = 9 records; 5 Present (p1, p2, p3, p7, p8Inactive) -> 5/9 = 55.6%
    // Nov: 7 seeded active enrolled; 2 Present -> 2/7 = 28.6%
    // Delta = 55.6 - 28.6 = +27 pp ("up")
    expect(decAnalytics.periodComparison.mode).toBe("previous_period");
    expect(decAnalytics.periodComparison.current).toMatchObject({
      completedSessions: 1,
      present: 5,
      totalRecords: 9,
      attendanceRate: 55.6,
    });
    expect(decAnalytics.periodComparison.previous).toMatchObject({
      completedSessions: 1,
      present: 2,
      totalRecords: 7,
      attendanceRate: 28.6,
    });
    expect(decAnalytics.periodComparison.deltaPoints).toBe(27);
    expect(decAnalytics.periodComparison.direction).toBe("up");

    // Filter options expose villages, batches [1, 2], and hasUnclassifiedVillage = true
    expect(decAnalytics.filterOptions.batches).toEqual([1, 2]);
    expect(decAnalytics.filterOptions.hasUnclassifiedVillage).toBe(true);
    expect(decAnalytics.filterOptions.villages).toEqual([
      "Desa Barat",
      "Desa Selatan",
      "Desa Utara",
    ]);

    // Village stats include Desa Utara (3/3 = 100%), Desa Selatan (2/3 = 66.7%), Desa Barat (0/2 = 0%), Tidak Terklasifikasi (0/1 = 0%)
    expect(decAnalytics.villageStats.map((v) => v.village)).toEqual([
      "Desa Utara",
      "Desa Selatan",
      "Desa Barat",
      UNCLASSIFIED_LABEL,
    ]);
    expect(decAnalytics.villageStats[0]?.attendanceRate).toBe(100);
    expect(decAnalytics.villageStats[3]).toMatchObject({
      village: UNCLASSIFIED_LABEL,
      filterValue: UNCLASSIFIED_FILTER_VALUE,
      isUnclassified: true,
      absent: 1,
      attendanceRate: 0,
    });

    // Participant stats: 9 unique participants in Dec; Top 5 all 100%, Bottom includes Absent participants
    expect(decAnalytics.participantStats.all).toHaveLength(9);
    expect(decAnalytics.participantStats.topPerformers).toHaveLength(5);
    expect(decAnalytics.participantStats.topPerformers.every((p) => p.attendanceRate === 100)).toBe(
      true,
    );
    expect(decAnalytics.participantStats.needsAttention[0]?.attendanceRate).toBe(0);

    // 2. All-time mode compares latest month (Dec 2026) vs previous month (Nov 2026)
    const allTime = await getAttendanceAnalytics(conn.db, ADMIN);
    expect(allTime.periodComparison.mode).toBe("latest_vs_previous_month");
    expect(allTime.periodComparison.deltaPoints).toBe(27);

    // 3. Village filter (Desa Utara) scopes summary, periodComparison, villageStats, and participantStats
    const utaraOnly = await getAttendanceAnalytics(conn.db, ADMIN, {
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
      village: "Desa Utara",
    });
    expect(utaraOnly.summary.uniqueParticipants).toBe(3);
    expect(utaraOnly.summary.attendanceRate).toBe(100);
    // Nov Desa Utara: p1 & p2 Present, p7 Absent -> 2/3 = 66.7%; Dec: 3/3 = 100%; Delta = +33.3 pp
    expect(utaraOnly.periodComparison.previous?.attendanceRate).toBe(66.7);
    expect(utaraOnly.periodComparison.deltaPoints).toBe(33.3);
    expect(utaraOnly.villageStats).toHaveLength(1);
    expect(utaraOnly.villageStats[0]?.village).toBe("Desa Utara");
    expect(utaraOnly.participantStats.all.every((p) => p.village === "Desa Utara")).toBe(true);

    // 4. Unclassified village filter + Batch 2 filter
    const unclassifiedOnly = await getAttendanceAnalytics(conn.db, ADMIN, {
      village: UNCLASSIFIED_FILTER_VALUE,
      batch: 2,
    });
    expect(unclassifiedOnly.summary.totalRecords).toBe(1);
    expect(unclassifiedOnly.summary.absent).toBe(1);
    expect(unclassifiedOnly.participantStats.all[0]?.participantId).toBe("GNS-99");

    // 5. Participant status filter ("inactive") preserves historical attendance for p8Inactive
    const inactiveOnly = await getAttendanceAnalytics(conn.db, ADMIN, {
      participantStatus: "inactive",
    });
    expect(inactiveOnly.summary.uniqueParticipants).toBe(1);
    expect(inactiveOnly.summary.present).toBe(1);
    expect(inactiveOnly.summary.attendanceRate).toBe(100);
    expect(inactiveOnly.participantStats.all[0]?.participantStatus).toBe("inactive");

    // 6. Validation errors on invalid batch / participantStatus
    await expect(getAttendanceAnalytics(conn.db, ADMIN, { batch: 0 })).rejects.toThrow(
      ValidationError,
    );
    await expect(
      getAttendanceAnalytics(conn.db, ADMIN, {
        participantStatus: "deleted" as never,
      }),
    ).rejects.toThrow(ValidationError);
  });
});

describe("Stage 13D — Analytics Export (CSV/Excel/Payload) & Admin-only export RBAC", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("enforces report:export for Admin only while keeping report:read for both Admin and Panitia", () => {
    expect(hasPermission(ADMIN.role, "report:read")).toBe(true);
    expect(hasPermission(ADMIN.role, "report:export")).toBe(true);
    expect(hasPermission(PANITIA.role, "report:read")).toBe(true);
    expect(hasPermission(PANITIA.role, "report:export")).toBe(false);
  });

  it("builds consistent filtered export payloads, RFC-4180 CSV with UTF-8 BOM, and 4-sheet Excel workbooks", async () => {
    // Insert a participant with commas & quotes in fullName and blank village to test RFC-4180 escaping & Unclassified handling
    const specialId = "10000000-0000-4000-8000-000000000088";
    await conn.db.insert(participants).values({
      id: specialId,
      participantId: "GNS-88",
      fullName: 'Siti "Aisyah", M.Pd.',
      batch: 2,
      group: null,
      village: "",
      qrToken: "qr-dev-gns-0088-v1",
      status: "active",
    });
    await conn.db.insert(sessionParticipants).values({
      sessionId: DEV_SEED_IDS.sessions.completed,
      participantId: specialId,
    });

    // 1. Filtered by date range + Unclassified village + Batch 2 + Active status
    const filtered = await getAttendanceAnalytics(conn.db, ADMIN, {
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
      village: UNCLASSIFIED_FILTER_VALUE,
      batch: 2,
      participantStatus: "active",
    });

    expect(buildAnalyticsFileSlug(filtered)).toBe(
      "gensus-attendance-analytics-2026-12-01-sd-2026-12-31-desa-tidak-terklasifikasi-batch-2-aktif",
    );
    expect(buildAnalyticsFilterSummary(filtered)).toBe(
      "Periode: 01-12-2026 s/d 31-12-2026 | Desa: Tidak Terklasifikasi | Batch 2 | Status Peserta: Aktif",
    );

    const payload = buildAnalyticsExportPayload(filtered);
    expect(payload.summary).toMatchObject({
      completedSessions: 1,
      uniqueParticipants: 1,
      totalRecords: 1,
      present: 0,
      absent: 1,
      attendanceRate: "0%",
    });
    expect(payload.villageRows).toHaveLength(1);
    expect(payload.villageRows[0]?.village).toBe(UNCLASSIFIED_LABEL);
    expect(payload.participantRows).toHaveLength(1);
    expect(payload.participantRows[0]?.fullName).toBe('Siti "Aisyah", M.Pd.');

    // RFC-4180 CSV with UTF-8 BOM, CRLF line endings, and proper double-quote escaping
    const csv = buildAnalyticsCsv(filtered);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv).toContain("GENSUS Attendance System — Attendance Analytics");
    expect(csv).toContain("CLOSING ROLL CALL (TERPISAH DARI ATTENDANCE STATUS — HANYA PRESENT)");
    expect(csv).toContain("PERBANDINGAN ANTARPERIODE");
    expect(csv).toContain("ANALISIS PER DESA (VILLAGE)");
    expect(csv).toContain("ANALISIS KEHADIRAN PESERTA");
    expect(csv).toContain('"Siti ""Aisyah"", M.Pd."');
    expect(csv).toContain(UNCLASSIFIED_LABEL);
    // Filtered out Desa Utara participants must NOT leak into filtered CSV
    expect(csv).not.toContain("Ahmad Fauzi");

    // Multi-sheet Excel structure (4 sheets, <= 31 chars per sheet name)
    const sheets = buildAnalyticsExcelSheets(filtered);
    expect(sheets).toHaveLength(4);
    expect(sheets.map((s) => s.sheet)).toEqual([
      "Ringkasan",
      "Tren Bulanan",
      "Per Desa",
      "Peserta",
    ]);
    for (const s of sheets) {
      expect((s.sheet ?? "").length).toBeLessThanOrEqual(31);
      expect("data" in s && s.data.length).toBeGreaterThanOrEqual(2);
    }

    // 2. Empty period handles zero denominator cleanly as "N/A" (never NaN/Infinity)
    const emptyRange = await getAttendanceAnalytics(conn.db, ADMIN, {
      dateFrom: "2026-01-01",
      dateTo: "2026-02-28",
    });
    expect(buildAnalyticsFileSlug(emptyRange)).toBe(
      "gensus-attendance-analytics-2026-01-01-sd-2026-02-28",
    );
    const emptyCsv = buildAnalyticsCsv(emptyRange);
    expect(emptyCsv).toContain("N/A");
    expect(emptyCsv).not.toContain("NaN");
    expect(emptyCsv).not.toContain("Infinity");
  });
});
