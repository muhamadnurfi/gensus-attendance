import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { Database } from "@/lib/db";
import { attendance, participants, sessionParticipants, sessions } from "@/lib/db/schema";
import { calculateAttendanceRate } from "../metrics";
import type {
  AdminDashboardData,
  DashboardSessionSnapshot,
  MonthlyAttendancePoint,
  PanitiaDashboardData,
  RecentAttendanceActivity,
} from "../types";

const MONTH_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

function getJakartaYearMonth(now: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: "Asia/Jakarta",
  }).formatToParts(now);

  const year = Number.parseInt(parts.find((p) => p.type === "year")?.value ?? "2026", 10);
  const month = Number.parseInt(parts.find((p) => p.type === "month")?.value ?? "1", 10);
  return { year, month };
}

function getMonthBounds(year: number, month: number): { start: string; end: string; key: string } {
  const mm = String(month).padStart(2, "0");
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dd = String(lastDay).padStart(2, "0");
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${dd}`,
    key: `${year}-${mm}`,
  };
}

interface RawSessionMeta {
  id: string;
  sessionName: string;
  sessionDate: string;
  startTime: string | null;
  endTime: string | null;
  status: "scheduled" | "ongoing" | "completed" | "cancelled";
}

function attachCountsToSnapshot(
  sessionRow: RawSessionMeta | null,
  countsBySessionId: Map<
    string,
    { total: number; present: number; sick: number; excused: number; absent: number }
  >,
): DashboardSessionSnapshot | null {
  if (!sessionRow) {
    return null;
  }

  const c = countsBySessionId.get(sessionRow.id) ?? {
    total: 0,
    present: 0,
    sick: 0,
    excused: 0,
    absent: 0,
  };

  return {
    ...sessionRow,
    totalParticipants: c.total,
    present: c.present,
    sick: c.sick,
    excused: c.excused,
    absent: c.absent,
    attendanceRate: calculateAttendanceRate(c.present, c.total),
  };
}

async function loadRecentActivity(
  db: Database,
  sessionId?: string,
): Promise<RecentAttendanceActivity[]> {
  const whereClause = sessionId ? eq(attendance.sessionId, sessionId) : undefined;
  const rows = await db
    .select({
      attendanceId: attendance.id,
      sessionId: sessions.id,
      sessionName: sessions.sessionName,
      participantId: participants.participantId,
      participantName: participants.fullName,
      attendanceStatus: attendance.attendanceStatus,
      stayedUntilEnd: attendance.stayedUntilEnd,
      recordedAt: attendance.updatedAt,
    })
    .from(attendance)
    .innerJoin(sessions, eq(attendance.sessionId, sessions.id))
    .innerJoin(participants, eq(attendance.participantId, participants.id))
    .where(whereClause)
    .orderBy(desc(attendance.updatedAt))
    .limit(10);

  return rows.map((r) => ({
    ...r,
    recordedAt: r.recordedAt.toISOString(),
  }));
}

export async function queryAdminDashboard(
  db: Database,
  now: Date = new Date(),
): Promise<AdminDashboardData> {
  const { year, month } = getJakartaYearMonth(now);
  const currentMonth = getMonthBounds(year, month);
  const currentMonthDate = new Date(Date.UTC(year, month - 1, 15));

  const months: Array<{ year: number; month: number; start: string; end: string; key: string }> =
    [];
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(year, month - 1 - offset, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    months.push({ year: y, month: m, ...getMonthBounds(y, m) });
  }

  const windowStart = months[0]?.start ?? currentMonth.start;
  const windowEnd = currentMonth.end;

  // Batch 1 (parallel): 1 combined scalar-subquery totals + sessions + recent activity
  const [totalsResult, completedInWindow, highlightCandidates, recentActivity] = await Promise.all([
    db.execute(sql`
      SELECT
        (SELECT COUNT(*)::int FROM participants) AS total_participants,
        (SELECT COUNT(*)::int FROM participants WHERE status = 'active') AS active_participants,
        (SELECT COUNT(*)::int FROM auth_users WHERE role = 'panitia') AS total_committees,
        (SELECT COUNT(*)::int FROM sessions) AS total_sessions
    `),
    db
      .select({
        id: sessions.id,
        sessionDate: sessions.sessionDate,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.status, "completed"),
          gte(sessions.sessionDate, windowStart),
          lte(sessions.sessionDate, windowEnd),
        ),
      ),
    db
      .select({
        id: sessions.id,
        sessionName: sessions.sessionName,
        sessionDate: sessions.sessionDate,
        startTime: sessions.startTime,
        endTime: sessions.endTime,
        status: sessions.status,
      })
      .from(sessions)
      .where(inArray(sessions.status, ["ongoing", "completed", "scheduled"]))
      .orderBy(desc(sessions.sessionDate), desc(sessions.startTime)),
    loadRecentActivity(db),
  ]);

  type TotalsRow = {
    total_participants: number;
    active_participants: number;
    total_committees: number;
    total_sessions: number;
  };
  const totalsRows = Array.isArray(totalsResult)
    ? (totalsResult as TotalsRow[])
    : ((totalsResult as { rows?: TotalsRow[] }).rows ?? []);
  const totalsRow = totalsRows[0];

  const ongoingRow = highlightCandidates.find((s) => s.status === "ongoing") ?? null;
  const latestCompletedRow = highlightCandidates.find((s) => s.status === "completed") ?? null;
  const scheduledRows = highlightCandidates.filter((s) => s.status === "scheduled");
  const nextScheduledRow = scheduledRows[scheduledRows.length - 1] ?? null;

  // Batch 2 (1 single query): fetch attendance status for ALL completed-in-window + highlight sessions together!
  const allRelevantSessionIds = Array.from(
    new Set([
      ...completedInWindow.map((s) => s.id),
      ...(ongoingRow ? [ongoingRow.id] : []),
      ...(latestCompletedRow ? [latestCompletedRow.id] : []),
      ...(nextScheduledRow ? [nextScheduledRow.id] : []),
    ]),
  );

  const attendanceRows =
    allRelevantSessionIds.length > 0
      ? await db
          .select({
            sessionId: sessionParticipants.sessionId,
            status: attendance.attendanceStatus,
          })
          .from(sessionParticipants)
          .leftJoin(
            attendance,
            and(
              eq(attendance.sessionId, sessionParticipants.sessionId),
              eq(attendance.participantId, sessionParticipants.participantId),
            ),
          )
          .where(inArray(sessionParticipants.sessionId, allRelevantSessionIds))
      : [];

  const countsBySessionId = new Map<
    string,
    { total: number; present: number; sick: number; excused: number; absent: number }
  >();
  for (const row of attendanceRows) {
    let bucket = countsBySessionId.get(row.sessionId);
    if (!bucket) {
      bucket = { total: 0, present: 0, sick: 0, excused: 0, absent: 0 };
      countsBySessionId.set(row.sessionId, bucket);
    }
    bucket.total += 1;
    if (row.status === "present") bucket.present += 1;
    else if (row.status === "sick") bucket.sick += 1;
    else if (row.status === "excused") bucket.excused += 1;
    else bucket.absent += 1;
  }

  const sessionMonthMap = new Map<string, string>();
  const monthlyStats = new Map<
    string,
    { completedSessions: number; present: number; totalRecords: number }
  >();
  for (const m of months) {
    monthlyStats.set(m.key, { completedSessions: 0, present: 0, totalRecords: 0 });
  }
  for (const s of completedInWindow) {
    const key = s.sessionDate.slice(0, 7);
    sessionMonthMap.set(s.id, key);
    const bucket = monthlyStats.get(key);
    if (bucket) {
      bucket.completedSessions += 1;
    }
  }

  let periodPresent = 0;
  let periodSick = 0;
  let periodExcused = 0;
  let periodAbsent = 0;

  for (const row of attendanceRows) {
    const key = sessionMonthMap.get(row.sessionId);
    if (!key) continue;

    const bucket = monthlyStats.get(key);
    if (bucket) {
      bucket.totalRecords += 1;
      if (row.status === "present") bucket.present += 1;
    }

    if (key === currentMonth.key) {
      if (row.status === "present") periodPresent += 1;
      else if (row.status === "sick") periodSick += 1;
      else if (row.status === "excused") periodExcused += 1;
      else periodAbsent += 1;
    }
  }

  const periodTotalRecords = periodPresent + periodSick + periodExcused + periodAbsent;
  const periodCompletedCount = monthlyStats.get(currentMonth.key)?.completedSessions ?? 0;

  const monthlyChart: MonthlyAttendancePoint[] = months.map((m) => {
    const bucket = monthlyStats.get(m.key) ?? {
      completedSessions: 0,
      present: 0,
      totalRecords: 0,
    };
    const label = MONTH_FORMATTER.format(new Date(Date.UTC(m.year, m.month - 1, 15)));
    return {
      monthKey: m.key,
      label,
      completedSessions: bucket.completedSessions,
      present: bucket.present,
      totalRecords: bucket.totalRecords,
      attendanceRate: calculateAttendanceRate(bucket.present, bucket.totalRecords),
    };
  });

  return {
    totals: {
      participants: Number(totalsRow?.total_participants ?? 0),
      activeParticipants: Number(totalsRow?.active_participants ?? 0),
      committees: Number(totalsRow?.total_committees ?? 0),
      sessions: Number(totalsRow?.total_sessions ?? 0),
    },
    currentPeriod: {
      monthLabel: MONTH_FORMATTER.format(currentMonthDate),
      completedSessions: periodCompletedCount,
      present: periodPresent,
      sick: periodSick,
      excused: periodExcused,
      absent: periodAbsent,
      attendanceRate: calculateAttendanceRate(periodPresent, periodTotalRecords),
    },
    ongoingSession: attachCountsToSnapshot(ongoingRow, countsBySessionId),
    latestCompletedSession: attachCountsToSnapshot(latestCompletedRow, countsBySessionId),
    nextScheduledSession: attachCountsToSnapshot(nextScheduledRow, countsBySessionId),
    recentActivity,
    monthlyChart,
  };
}

export async function queryPanitiaDashboard(db: Database): Promise<PanitiaDashboardData> {
  const [ongoingRows, upcomingRows] = await Promise.all([
    db
      .select({
        id: sessions.id,
        sessionName: sessions.sessionName,
        sessionDate: sessions.sessionDate,
        startTime: sessions.startTime,
        endTime: sessions.endTime,
        status: sessions.status,
      })
      .from(sessions)
      .where(eq(sessions.status, "ongoing"))
      .orderBy(desc(sessions.sessionDate), desc(sessions.startTime))
      .limit(1),
    db
      .select({
        id: sessions.id,
        sessionName: sessions.sessionName,
        sessionDate: sessions.sessionDate,
        startTime: sessions.startTime,
        endTime: sessions.endTime,
        status: sessions.status,
      })
      .from(sessions)
      .where(eq(sessions.status, "scheduled"))
      .orderBy(asc(sessions.sessionDate), asc(sessions.startTime))
      .limit(1),
  ]);

  const ongoingRow = ongoingRows[0] ?? null;
  const upcomingRow = upcomingRows[0] ?? null;
  const targetIds = [ongoingRow?.id, upcomingRow?.id].filter((id): id is string => Boolean(id));

  const [attendanceRows, recentActivity] = await Promise.all([
    targetIds.length > 0
      ? db
          .select({
            sessionId: sessionParticipants.sessionId,
            status: attendance.attendanceStatus,
          })
          .from(sessionParticipants)
          .leftJoin(
            attendance,
            and(
              eq(attendance.sessionId, sessionParticipants.sessionId),
              eq(attendance.participantId, sessionParticipants.participantId),
            ),
          )
          .where(inArray(sessionParticipants.sessionId, targetIds))
      : Promise.resolve([]),
    loadRecentActivity(db, ongoingRow?.id),
  ]);

  const countsBySessionId = new Map<
    string,
    { total: number; present: number; sick: number; excused: number; absent: number }
  >();
  for (const row of attendanceRows) {
    let bucket = countsBySessionId.get(row.sessionId);
    if (!bucket) {
      bucket = { total: 0, present: 0, sick: 0, excused: 0, absent: 0 };
      countsBySessionId.set(row.sessionId, bucket);
    }
    bucket.total += 1;
    if (row.status === "present") bucket.present += 1;
    else if (row.status === "sick") bucket.sick += 1;
    else if (row.status === "excused") bucket.excused += 1;
    else bucket.absent += 1;
  }

  return {
    activeSession: attachCountsToSnapshot(ongoingRow, countsBySessionId),
    upcomingSession: attachCountsToSnapshot(upcomingRow, countsBySessionId),
    recentActivity,
  };
}
