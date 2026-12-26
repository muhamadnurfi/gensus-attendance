import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/lib/db";
import {
  type AttendanceStatus,
  attendance,
  type ParticipantStatus,
  participants,
  sessionParticipants,
  sessions,
} from "@/lib/db/schema";
import { ValidationError } from "@/lib/errors";
import { formatDateDdMmYyyy } from "@/lib/format-date";
import {
  type AnalyticsEnrichedRowInput,
  aggregateAnalyticsOverview,
  aggregateParticipantAnalytics,
  aggregateVillageAnalytics,
  computePeriodComparison,
  resolveComparisonPeriods,
  UNCLASSIFIED_FILTER_VALUE,
} from "../metrics";
import type { AnalyticsFilters, AnalyticsResult } from "../types";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function formatAppliedRangeLabel(dateFrom: string | null, dateTo: string | null): string {
  if (dateFrom && dateTo) {
    return `${formatDateDdMmYyyy(dateFrom)} s/d ${formatDateDdMmYyyy(dateTo)}`;
  }
  if (dateFrom) {
    return `Mulai ${formatDateDdMmYyyy(dateFrom)}`;
  }
  if (dateTo) {
    return `Sampai ${formatDateDdMmYyyy(dateTo)}`;
  }
  return "Semua Periode";
}

function validateFilters(filters: AnalyticsFilters): {
  dateFrom: string | null;
  dateTo: string | null;
  village: string | null;
  batch: number | null;
  participantStatus: ParticipantStatus | null;
} {
  const dateFrom = filters.dateFrom?.trim() || null;
  const dateTo = filters.dateTo?.trim() || null;

  if (dateFrom && !ISO_DATE_PATTERN.test(dateFrom)) {
    throw new ValidationError("Format tanggal mulai harus YYYY-MM-DD.");
  }
  if (dateTo && !ISO_DATE_PATTERN.test(dateTo)) {
    throw new ValidationError("Format tanggal akhir harus YYYY-MM-DD.");
  }
  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw new ValidationError("Tanggal mulai tidak boleh melebihi tanggal akhir.");
  }

  let batch: number | null = null;
  if (filters.batch !== undefined) {
    if (!Number.isInteger(filters.batch) || filters.batch < 1) {
      throw new ValidationError("Filter Batch harus berupa bilangan bulat minimal 1.");
    }
    batch = filters.batch;
  }

  let participantStatus: ParticipantStatus | null = null;
  if (filters.participantStatus !== undefined) {
    if (filters.participantStatus !== "active" && filters.participantStatus !== "inactive") {
      throw new ValidationError("Filter status peserta harus active atau inactive.");
    }
    participantStatus = filters.participantStatus;
  }

  const village = filters.village?.trim() || null;

  return {
    dateFrom,
    dateTo,
    village,
    batch,
    participantStatus,
  };
}

/**
 * Canonical Attendance Analytics query (Stage 13B + 13C):
 * - Strictly includes ONLY sessions with `status = 'completed'` (excludes scheduled/ongoing/cancelled).
 * - Anchors on `session_participants LEFT JOIN attendance` (100% consistent with Monthly Recap,
 *   Session History, Daily Report, Dashboard, and Participant Profile; never fabricates attendance rows).
 * - Resolves missing attendance records virtually as `"absent"` with `stayedUntilEnd = null`.
 * - Fetches active + period-comparison windows in ONE combined query, then partitions in memory.
 * - Preserves blank/null historical Village classifications as `"Tidak Terklasifikasi"`.
 * - Executes in <= 3 SQL round trips to stay well within Cloudflare Workers Free CPU limits.
 */
export async function queryAttendanceAnalytics(
  db: Database,
  rawFilters: AnalyticsFilters = {},
): Promise<AnalyticsResult> {
  const filters = validateFilters(rawFilters);

  // Batch 1 (parallel, 2 queries): all completed session headers (for bounds + comparison) & participant facets.
  const [allCompletedSessions, facetRows] = await Promise.all([
    db
      .select({
        id: sessions.id,
        sessionDate: sessions.sessionDate,
      })
      .from(sessions)
      .where(eq(sessions.status, "completed"))
      .orderBy(asc(sessions.sessionDate), asc(sessions.createdAt)),
    db
      .selectDistinct({
        village: participants.village,
        batch: participants.batch,
      })
      .from(participants),
  ]);

  const earliest = allCompletedSessions[0]?.sessionDate ?? null;
  const latest = allCompletedSessions[allCompletedSessions.length - 1]?.sessionDate ?? null;

  const villageSet = new Set<string>();
  const batchSet = new Set<number>();
  let hasUnclassifiedVillage = false;

  for (const row of facetRows) {
    const trimmedVillage = row.village?.trim() ?? "";
    if (trimmedVillage.length > 0) {
      villageSet.add(trimmedVillage);
    } else {
      hasUnclassifiedVillage = true;
    }
    if (Number.isInteger(row.batch) && row.batch >= 1) {
      batchSet.add(row.batch);
    }
  }

  const filterOptions = {
    villages: Array.from(villageSet).sort((a, b) => a.localeCompare(b, "id")),
    batches: Array.from(batchSet).sort((a, b) => a - b),
    hasUnclassifiedVillage,
  };

  const completedInPeriod = allCompletedSessions.filter((s) => {
    if (filters.dateFrom && s.sessionDate < filters.dateFrom) return false;
    if (filters.dateTo && s.sessionDate > filters.dateTo) return false;
    return true;
  });

  const comparisonPlan = resolveComparisonPeriods(filters.dateFrom, filters.dateTo, latest);
  const currentWindow = comparisonPlan.current;
  const previousWindow = comparisonPlan.previous;

  const comparisonCurrentSessions = currentWindow
    ? allCompletedSessions.filter(
        (s) => s.sessionDate >= currentWindow.dateFrom && s.sessionDate <= currentWindow.dateTo,
      )
    : [];

  const comparisonPreviousSessions = previousWindow
    ? allCompletedSessions.filter(
        (s) => s.sessionDate >= previousWindow.dateFrom && s.sessionDate <= previousWindow.dateTo,
      )
    : [];

  const activeSessionIdSet = new Set(completedInPeriod.map((s) => s.id));
  const comparisonCurrentIdSet = new Set(comparisonCurrentSessions.map((s) => s.id));
  const comparisonPreviousIdSet = new Set(comparisonPreviousSessions.map((s) => s.id));

  const combinedSessionIds = Array.from(
    new Set([...activeSessionIdSet, ...comparisonCurrentIdSet, ...comparisonPreviousIdSet]),
  );

  const sessionDateById = new Map<string, string>(
    allCompletedSessions.map((s) => [s.id, s.sessionDate]),
  );

  // Batch 2 (1 single query for active + comparison periods; skipped if 0 completed sessions match).
  const rawAttendanceRows =
    combinedSessionIds.length > 0
      ? await (async () => {
          const conditions = [inArray(sessionParticipants.sessionId, combinedSessionIds)];

          if (filters.batch !== null) {
            conditions.push(eq(participants.batch, filters.batch));
          }
          if (filters.participantStatus !== null) {
            conditions.push(eq(participants.status, filters.participantStatus));
          }
          if (filters.village !== null) {
            if (filters.village === UNCLASSIFIED_FILTER_VALUE) {
              conditions.push(sql`BTRIM(COALESCE(${participants.village}, '')) = ''`);
            } else {
              conditions.push(sql`BTRIM(${participants.village}) = ${filters.village}`);
            }
          }

          return db
            .select({
              sessionId: sessionParticipants.sessionId,
              participantUuid: sessionParticipants.participantId,
              participantId: participants.participantId,
              fullName: participants.fullName,
              village: participants.village,
              batch: participants.batch,
              participantStatus: participants.status,
              attendanceStatus: attendance.attendanceStatus,
              stayedUntilEnd: attendance.stayedUntilEnd,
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
            .where(and(...conditions));
        })()
      : [];

  const activeRows: AnalyticsEnrichedRowInput[] = [];
  const comparisonCurrentRows: AnalyticsEnrichedRowInput[] = [];
  const comparisonPreviousRows: AnalyticsEnrichedRowInput[] = [];

  for (const row of rawAttendanceRows) {
    const sessionDate = sessionDateById.get(row.sessionId);
    if (!sessionDate) continue;
    const resolvedStatus: AttendanceStatus = row.attendanceStatus ?? "absent";
    const normalized: AnalyticsEnrichedRowInput = {
      sessionId: row.sessionId,
      sessionDate,
      participantUuid: row.participantUuid,
      participantId: row.participantId,
      fullName: row.fullName,
      village: row.village,
      batch: row.batch,
      participantStatus: row.participantStatus,
      attendanceStatus: resolvedStatus,
      stayedUntilEnd: resolvedStatus === "present" ? row.stayedUntilEnd : null,
    };

    if (activeSessionIdSet.has(row.sessionId)) {
      activeRows.push(normalized);
    }
    if (comparisonCurrentIdSet.has(row.sessionId)) {
      comparisonCurrentRows.push(normalized);
    }
    if (comparisonPreviousIdSet.has(row.sessionId)) {
      comparisonPreviousRows.push(normalized);
    }
  }

  const { summary, monthlyTrends } = aggregateAnalyticsOverview(completedInPeriod, activeRows, {
    dateFrom: filters.dateFrom,
    dateTo: filters.dateTo,
  });

  const periodComparison = computePeriodComparison(
    comparisonPlan,
    comparisonCurrentSessions,
    comparisonCurrentRows,
    comparisonPreviousSessions,
    comparisonPreviousRows,
  );

  const villageStats = aggregateVillageAnalytics(activeRows);
  const participantStats = aggregateParticipantAnalytics(activeRows);

  return {
    appliedRange: {
      dateFrom: filters.dateFrom,
      dateTo: filters.dateTo,
      label: formatAppliedRangeLabel(filters.dateFrom, filters.dateTo),
    },
    appliedFilters: {
      village: filters.village,
      batch: filters.batch,
      participantStatus: filters.participantStatus,
    },
    availableDateBounds: {
      earliest,
      latest,
    },
    summary,
    periodComparison,
    monthlyTrends,
    villageStats,
    participantStats,
    filterOptions,
  };
}
