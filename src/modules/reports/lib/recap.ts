import { and, asc, count, desc, eq, gte, ilike, inArray, lte, or } from "drizzle-orm";
import type { Database } from "@/lib/db";
import {
  type AttendanceStatus,
  attendance,
  participants,
  sessionParticipants,
  sessions,
} from "@/lib/db/schema";
import { ValidationError } from "@/lib/errors";
import { calculateAttendanceRate } from "../metrics";
import type {
  MonthlyRecapCell,
  MonthlyRecapFilters,
  MonthlyRecapResult,
  MonthlyRecapRow,
  SessionHistoryFilters,
  SessionHistoryItem,
  SessionHistoryResult,
} from "../types";

const PERIOD_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function getMonthDateBounds(year: number, month: number): { start: string; end: string } {
  const mm = String(month).padStart(2, "0");
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dd = String(lastDay).padStart(2, "0");
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${dd}`,
  };
}

export async function querySessionHistory(
  db: Database,
  filters: SessionHistoryFilters = {},
): Promise<SessionHistoryResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 15));
  const offset = (page - 1) * pageSize;

  // PRD 14.1: Session History ONLY shows sessions with status = "completed" (Selesai).
  const conditions = [eq(sessions.status, "completed")];

  const trimmed = filters.search?.trim();
  if (trimmed) {
    conditions.push(ilike(sessions.sessionName, `%${trimmed}%`));
  }
  if (filters.dateFrom) {
    conditions.push(gte(sessions.sessionDate, filters.dateFrom));
  }
  if (filters.dateTo) {
    conditions.push(lte(sessions.sessionDate, filters.dateTo));
  }

  const whereClause = and(...conditions);
  const orderBy =
    filters.sort === "oldest"
      ? [asc(sessions.sessionDate), asc(sessions.startTime)]
      : [desc(sessions.sessionDate), desc(sessions.startTime)];

  const [totalRows, sessionRows] = await Promise.all([
    db.select({ value: count() }).from(sessions).where(whereClause),
    db
      .select({
        id: sessions.id,
        sessionName: sessions.sessionName,
        sessionDate: sessions.sessionDate,
        startTime: sessions.startTime,
        endTime: sessions.endTime,
      })
      .from(sessions)
      .where(whereClause)
      .orderBy(...orderBy)
      .limit(pageSize)
      .offset(offset),
  ]);
  const [totalRow] = totalRows;

  const sessionIds = sessionRows.map((s) => s.id);
  const attendanceRows =
    sessionIds.length > 0
      ? await db
          .select({
            sessionId: sessionParticipants.sessionId,
            status: attendance.attendanceStatus,
            stayedUntilEnd: attendance.stayedUntilEnd,
          })
          .from(sessionParticipants)
          .leftJoin(
            attendance,
            and(
              eq(attendance.sessionId, sessionParticipants.sessionId),
              eq(attendance.participantId, sessionParticipants.participantId),
            ),
          )
          .where(inArray(sessionParticipants.sessionId, sessionIds))
      : [];

  const statsMap = new Map<
    string,
    {
      total: number;
      present: number;
      sick: number;
      excused: number;
      absent: number;
      stayedTrue: number;
      stayedFalse: number;
    }
  >();

  for (const id of sessionIds) {
    statsMap.set(id, {
      total: 0,
      present: 0,
      sick: 0,
      excused: 0,
      absent: 0,
      stayedTrue: 0,
      stayedFalse: 0,
    });
  }

  for (const row of attendanceRows) {
    const bucket = statsMap.get(row.sessionId);
    if (!bucket) continue;
    bucket.total += 1;
    if (row.status === "present") {
      bucket.present += 1;
      if (row.stayedUntilEnd === true) bucket.stayedTrue += 1;
      else if (row.stayedUntilEnd === false) bucket.stayedFalse += 1;
    } else if (row.status === "sick") {
      bucket.sick += 1;
    } else if (row.status === "excused") {
      bucket.excused += 1;
    } else {
      bucket.absent += 1;
    }
  }

  const items: SessionHistoryItem[] = sessionRows.map((s) => {
    const stats = statsMap.get(s.id) ?? {
      total: 0,
      present: 0,
      sick: 0,
      excused: 0,
      absent: 0,
      stayedTrue: 0,
      stayedFalse: 0,
    };
    return {
      ...s,
      totalParticipants: stats.total,
      present: stats.present,
      sick: stats.sick,
      excused: stats.excused,
      absent: stats.absent,
      stayedTrue: stats.stayedTrue,
      stayedFalse: stats.stayedFalse,
      attendanceRate: calculateAttendanceRate(stats.present, stats.total),
    };
  });

  return {
    items,
    total: totalRow?.value ?? 0,
    page,
    pageSize,
  };
}

export async function queryMonthlyRecap(
  db: Database,
  filters: MonthlyRecapFilters,
): Promise<MonthlyRecapResult> {
  const { month, year } = filters;
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new ValidationError("Bulan laporan harus berada di antara 1 sampai 12.");
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new ValidationError("Tahun laporan tidak valid.");
  }

  const bounds = getMonthDateBounds(year, month);
  const periodLabel = PERIOD_FORMATTER.format(new Date(Date.UTC(year, month - 1, 15)));

  const participantConditions = [];
  if (filters.group) {
    participantConditions.push(eq(participants.group, filters.group));
  }
  if (filters.village) {
    participantConditions.push(eq(participants.village, filters.village));
  }
  const trimmedSearch = filters.participantSearch?.trim();
  if (trimmedSearch) {
    const pattern = `%${trimmedSearch}%`;
    participantConditions.push(
      or(ilike(participants.participantId, pattern), ilike(participants.fullName, pattern)),
    );
  }

  const hasParticipantFilters = participantConditions.length > 0;

  // Batch 1 (parallel): completed sessions, matching participants, and (only if filtered) distinct group/village options
  const [completedSessions, allMatchingParticipants, distinctFilterPairs] = await Promise.all([
    db
      .select({
        id: sessions.id,
        sessionName: sessions.sessionName,
        sessionDate: sessions.sessionDate,
        startTime: sessions.startTime,
        endTime: sessions.endTime,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.status, "completed"),
          gte(sessions.sessionDate, bounds.start),
          lte(sessions.sessionDate, bounds.end),
        ),
      )
      .orderBy(asc(sessions.sessionDate), asc(sessions.startTime)),
    db
      .select()
      .from(participants)
      .where(hasParticipantFilters ? and(...participantConditions) : undefined)
      .orderBy(asc(participants.participantId), asc(participants.fullName)),
    hasParticipantFilters
      ? db
          .selectDistinct({ group: participants.group, village: participants.village })
          .from(participants)
      : Promise.resolve(null),
  ]);

  const filterSource = distinctFilterPairs ?? allMatchingParticipants;
  const groupOptions = Array.from(
    new Set(
      filterSource
        .map((r) => r.group)
        .filter((g): g is string => typeof g === "string" && g.length > 0),
    ),
  ).sort((a, b) => a.localeCompare(b));
  const villageOptions = Array.from(new Set(filterSource.map((r) => r.village))).sort((a, b) =>
    a.localeCompare(b),
  );

  const sessionIds = completedSessions.map((s) => s.id);

  // Batch 2: enrolled session roster LEFT JOIN attendance records (enrolled without record defaults to "absent")
  const periodAttendance =
    sessionIds.length > 0
      ? await db
          .select({
            sessionId: sessionParticipants.sessionId,
            participantUuid: sessionParticipants.participantId,
            attendanceStatus: attendance.attendanceStatus,
            stayedUntilEnd: attendance.stayedUntilEnd,
          })
          .from(sessionParticipants)
          .leftJoin(
            attendance,
            and(
              eq(attendance.sessionId, sessionParticipants.sessionId),
              eq(attendance.participantId, sessionParticipants.participantId),
            ),
          )
          .where(inArray(sessionParticipants.sessionId, sessionIds))
      : [];

  // Map: participantUuid -> Map<sessionId, { attendanceStatus, stayedUntilEnd }>
  const participantRecordMap = new Map<
    string,
    Map<string, { attendanceStatus: AttendanceStatus; stayedUntilEnd: boolean | null }>
  >();

  for (const rec of periodAttendance) {
    let sessionMap = participantRecordMap.get(rec.participantUuid);
    if (!sessionMap) {
      sessionMap = new Map();
      participantRecordMap.set(rec.participantUuid, sessionMap);
    }
    const resolvedStatus: AttendanceStatus = rec.attendanceStatus ?? "absent";
    sessionMap.set(rec.sessionId, {
      attendanceStatus: resolvedStatus,
      stayedUntilEnd: resolvedStatus === "present" ? rec.stayedUntilEnd : null,
    });
  }

  const rows: MonthlyRecapRow[] = [];
  let sumPresent = 0;
  let sumSick = 0;
  let sumExcused = 0;
  let sumAbsent = 0;

  for (const p of allMatchingParticipants) {
    const sessionMap = participantRecordMap.get(p.id);
    // Inactive participants without any record in this month should not clutter future months
    if (p.status === "inactive" && (!sessionMap || sessionMap.size === 0)) {
      continue;
    }

    let totalPresent = 0;
    let totalSick = 0;
    let totalExcused = 0;
    let totalAbsent = 0;
    let stayedUntilEndCount = 0;

    const cells: MonthlyRecapCell[] = completedSessions.map((s) => {
      const rec = sessionMap?.get(s.id);
      if (!rec) {
        return { sessionId: s.id, attendanceStatus: null, stayedUntilEnd: null };
      }

      if (rec.attendanceStatus === "present") {
        totalPresent += 1;
        if (rec.stayedUntilEnd === true) stayedUntilEndCount += 1;
      } else if (rec.attendanceStatus === "sick") {
        totalSick += 1;
      } else if (rec.attendanceStatus === "excused") {
        totalExcused += 1;
      } else {
        totalAbsent += 1;
      }

      return {
        sessionId: s.id,
        attendanceStatus: rec.attendanceStatus,
        stayedUntilEnd: rec.stayedUntilEnd,
      };
    });

    // Optional filter by Attendance Status: keep participants having at least 1 matching status in the period
    if (filters.attendanceStatus) {
      const hasMatchingStatus = cells.some(
        (cell) => cell.attendanceStatus === filters.attendanceStatus,
      );
      if (!hasMatchingStatus) {
        continue;
      }
    }

    const totalSessions = totalPresent + totalSick + totalExcused + totalAbsent;
    const attendanceRate = calculateAttendanceRate(totalPresent, totalSessions);

    sumPresent += totalPresent;
    sumSick += totalSick;
    sumExcused += totalExcused;
    sumAbsent += totalAbsent;

    rows.push({
      participantUuid: p.id,
      participantId: p.participantId,
      fullName: p.fullName,
      group: p.group,
      village: p.village,
      participantStatus: p.status,
      cells,
      totalPresent,
      totalSick,
      totalExcused,
      totalAbsent,
      totalSessions,
      stayedUntilEndCount,
      attendanceRate,
    });
  }

  const grandTotalRecords = sumPresent + sumSick + sumExcused + sumAbsent;

  return {
    month,
    year,
    periodLabel,
    sessions: completedSessions,
    rows,
    summary: {
      completedSessionsCount: completedSessions.length,
      participantsCount: rows.length,
      totalPresent: sumPresent,
      totalSick: sumSick,
      totalExcused: sumExcused,
      totalAbsent: sumAbsent,
      overallAttendanceRate: calculateAttendanceRate(sumPresent, grandTotalRecords),
    },
    filterOptions: {
      groups: groupOptions,
      villages: villageOptions,
    },
  };
}
