import { and, asc, desc, eq, ne } from "drizzle-orm";
import type { Database } from "@/lib/db";
import {
  type AttendanceStatus,
  attendance,
  participants,
  sessionParticipants,
  sessions,
} from "@/lib/db/schema";
import { ValidationError } from "@/lib/errors";
import { filterDailyReportResult, summarizeDailyReportRows } from "../metrics";
import type {
  DailyReportFilters,
  DailyReportResult,
  DailyReportRow,
  DailyReportSessionOption,
} from "../types";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const DAILY_DATE_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function getJakartaTodayIso(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Jakarta",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function formatIndonesianDateLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map((v) => Number.parseInt(v, 10));
  if (!y || !m || !d) return isoDate;
  return DAILY_DATE_FORMATTER.format(new Date(Date.UTC(y, m - 1, d)));
}

/**
 * Shared Daily Report query (Laporan Harian):
 * - Excludes cancelled sessions (consistent with Monthly Recap & PRD 5.9).
 * - Uses `session_participants LEFT JOIN attendance` (Opsi A — 100% consistent with
 *   Monthly Recap, Session Detail, Session History, and Dashboard: enrolled active
 *   participants without an attendance row resolve as default "absent" without creating
 *   fake attendance/scan rows; inactive participants not enrolled in the session are excluded).
 * - Supports selecting a specific session when multiple sessions occur on the same date.
 */
export async function queryDailyReport(
  db: Database,
  filters: DailyReportFilters = {},
  now: Date = new Date(),
): Promise<DailyReportResult> {
  const rawDate = filters.date?.trim();
  if (rawDate && !ISO_DATE_PATTERN.test(rawDate)) {
    throw new ValidationError("Format tanggal laporan harus YYYY-MM-DD.");
  }

  // Batch 1: load non-cancelled session dates (for default date resolution & quick selector)
  // and (if sessionId is provided without date) resolve the target session directly.
  const [dateRows, explicitSessionRows] = await Promise.all([
    db
      .selectDistinct({ sessionDate: sessions.sessionDate })
      .from(sessions)
      .where(ne(sessions.status, "cancelled"))
      .orderBy(desc(sessions.sessionDate))
      .limit(90),
    filters.sessionId && !rawDate
      ? db
          .select({
            id: sessions.id,
            sessionDate: sessions.sessionDate,
            status: sessions.status,
          })
          .from(sessions)
          .where(and(eq(sessions.id, filters.sessionId), ne(sessions.status, "cancelled")))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const availableDates = dateRows.map((r) => r.sessionDate);
  const resolvedDate =
    rawDate ?? explicitSessionRows[0]?.sessionDate ?? availableDates[0] ?? getJakartaTodayIso(now);
  const dateLabel = formatIndonesianDateLabel(resolvedDate);

  // Batch 2: all non-cancelled sessions on the resolved date
  const sessionsOnDate: DailyReportSessionOption[] = await db
    .select({
      id: sessions.id,
      sessionName: sessions.sessionName,
      sessionDate: sessions.sessionDate,
      startTime: sessions.startTime,
      endTime: sessions.endTime,
      status: sessions.status,
    })
    .from(sessions)
    .where(and(eq(sessions.sessionDate, resolvedDate), ne(sessions.status, "cancelled")))
    .orderBy(asc(sessions.startTime), asc(sessions.createdAt));

  const selectedSession =
    (filters.sessionId ? sessionsOnDate.find((s) => s.id === filters.sessionId) : undefined) ??
    sessionsOnDate[0] ??
    null;

  if (!selectedSession) {
    return {
      date: resolvedDate,
      dateLabel,
      sessionsOnDate,
      selectedSession: null,
      availableDates,
      rows: [],
      summary: summarizeDailyReportRows([]),
      filterOptions: {
        groups: [],
        villages: [],
      },
    };
  }

  // Batch 3: enrolled session roster LEFT JOIN actual attendance rows (ordered deterministically)
  const rawRows = await db
    .select({
      participantUuid: participants.id,
      participantId: participants.participantId,
      fullName: participants.fullName,
      group: participants.group,
      village: participants.village,
      participantStatus: participants.status,
      attendanceStatus: attendance.attendanceStatus,
      stayedUntilEnd: attendance.stayedUntilEnd,
      recordedAt: attendance.recordedAt,
    })
    .from(sessionParticipants)
    .innerJoin(participants, eq(sessionParticipants.participantId, participants.id))
    .leftJoin(
      attendance,
      and(
        eq(attendance.sessionId, sessionParticipants.sessionId),
        eq(attendance.participantId, sessionParticipants.participantId),
      ),
    )
    .where(eq(sessionParticipants.sessionId, selectedSession.id))
    .orderBy(asc(participants.participantId), asc(participants.fullName));

  const allRows: DailyReportRow[] = rawRows.map((row) => {
    const resolvedStatus: AttendanceStatus = row.attendanceStatus ?? "absent";
    return {
      participantUuid: row.participantUuid,
      participantId: row.participantId,
      fullName: row.fullName,
      group: row.group,
      village: row.village,
      participantStatus: row.participantStatus,
      attendanceStatus: resolvedStatus,
      stayedUntilEnd: resolvedStatus === "present" ? row.stayedUntilEnd : null,
      recordedAt: row.recordedAt ? row.recordedAt.toISOString() : null,
    };
  });

  const groups = Array.from(
    new Set(
      allRows.map((r) => r.group).filter((g): g is string => typeof g === "string" && g.length > 0),
    ),
  ).sort((a, b) => a.localeCompare(b));
  const villages = Array.from(new Set(allRows.map((r) => r.village))).sort((a, b) =>
    a.localeCompare(b),
  );

  const baseResult: DailyReportResult = {
    date: resolvedDate,
    dateLabel,
    sessionsOnDate,
    selectedSession,
    availableDates,
    rows: allRows,
    summary: summarizeDailyReportRows(allRows),
    filterOptions: {
      groups,
      villages,
    },
  };

  return filterDailyReportResult(baseResult, {
    participantSearch: filters.participantSearch,
    group: filters.group,
    village: filters.village,
    attendanceStatus: filters.attendanceStatus,
  });
}
