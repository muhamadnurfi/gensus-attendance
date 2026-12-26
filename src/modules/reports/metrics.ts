import type { AttendanceStatus, ParticipantStatus } from "@/lib/db/schema";
import type {
  AnalyticsComparisonMode,
  AnalyticsMonthlyTrendPoint,
  AnalyticsParticipantStat,
  AnalyticsPeriodComparison,
  AnalyticsPeriodSnapshot,
  AnalyticsSummary,
  AnalyticsVillageStat,
  AttendanceMetricsSummary,
  DailyReportActiveFilters,
  DailyReportResult,
  DailyReportRow,
  DailyReportSummary,
} from "./types";

export const UNCLASSIFIED_LABEL = "Tidak Terklasifikasi" as const;
export const UNCLASSIFIED_FILTER_VALUE = "__unclassified__" as const;

export interface AnalyticsAttendanceRowInput extends AttendanceSummaryRowInput {
  sessionId: string;
  sessionDate: string; // YYYY-MM-DD
  participantUuid: string;
}

export interface AnalyticsEnrichedRowInput extends AnalyticsAttendanceRowInput {
  participantId: string;
  fullName: string;
  village: string | null | undefined;
  batch: number;
  participantStatus: ParticipantStatus;
}

export interface AnalyticsComparisonWindow {
  dateFrom: string;
  dateTo: string;
  label: string;
}

export interface AnalyticsComparisonPlan {
  mode: AnalyticsComparisonMode;
  description: string;
  current: AnalyticsComparisonWindow | null;
  previous: AnalyticsComparisonWindow | null;
}

export interface AnalyticsCompletedSessionInput {
  id: string;
  sessionDate: string; // YYYY-MM-DD
}

const ANALYTICS_MONTH_SHORT_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const ANALYTICS_MONTH_FULL_FORMATTER = new Intl.DateTimeFormat("id-ID", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export interface AttendanceSummaryRowInput {
  attendanceStatus: AttendanceStatus;
  stayedUntilEnd: boolean | null;
}

export interface ParticipantHistoryFilterableRow extends AttendanceSummaryRowInput {
  sessionDate: string;
  sessionName: string;
}

export interface ParticipantHistoryFilterCriteria {
  dateFrom?: string;
  dateTo?: string;
  attendanceStatus?: AttendanceStatus;
  search?: string;
}

export interface FilteredParticipantHistoryResult<T extends ParticipantHistoryFilterableRow> {
  /** Completed sessions within the active date range (source of truth for the 9 KPI cards). */
  periodRows: T[];
  /** Rows matching date range + attendanceStatus + search (rendered in table & exports). */
  filteredRows: T[];
  /** 9-metric summary computed over `periodRows` so status/search filters never distort period KPIs. */
  summary: AttendanceMetricsSummary;
}

/**
 * PRD Section 5.9 & 15.5 — Attendance Rate calculation.
 * Formula: Present / CompletedSessions * 100%
 * Returns `null` when there are 0 completed sessions (formatted as "N/A").
 */
export function calculateAttendanceRate(
  presentCount: number,
  completedSessionsCount: number,
): number | null {
  if (completedSessionsCount <= 0) {
    return null;
  }
  return Math.round((presentCount / completedSessionsCount) * 1000) / 10;
}

export function formatAttendanceRate(rate: number | null): string {
  if (rate === null) {
    return "N/A";
  }
  return `${rate.toFixed(1).replace(/\.0$/, "")}%`;
}

/**
 * Formats an Attendance Rate delta in percentage points (pp).
 * Returns "N/A" when either comparison period has 0 denominator.
 */
export function formatRateDelta(deltaPoints: number | null): string {
  if (deltaPoints === null) {
    return "N/A";
  }
  const normalized = Object.is(deltaPoints, -0) ? 0 : deltaPoints;
  const formatted = Math.abs(normalized).toFixed(1).replace(/\.0$/, "");
  if (normalized > 0) return `+${formatted} pp`;
  if (normalized < 0) return `-${formatted} pp`;
  return "0 pp";
}

/**
 * Shared Attendance Status label formatter for UI filters & PDF/Excel/CSV exports.
 */
export function formatDailyAttendanceStatusLabel(status: AttendanceStatus): string {
  if (status === "present") return "Present";
  if (status === "excused") return "Excused (Izin)";
  if (status === "sick") return "Sick (Sakit)";
  return "Absent";
}

/**
 * Shared Daily Report Stayed Until the End formatter (applies ONLY when Present).
 */
export function formatDailyStayedLabel(
  attendanceStatus: AttendanceStatus,
  stayedUntilEnd: boolean | null,
): string {
  if (attendanceStatus !== "present") {
    return "—";
  }
  if (stayedUntilEnd === true) return "Ya";
  if (stayedUntilEnd === false) return "Tidak";
  return "Belum Dikonfirmasi";
}

/**
 * Standardized Pre-Stage 10 Closing Roll Call label formatter (applies ONLY when Present).
 * Matches `StayedUntilEndBadge`: "Sampai Selesai" | "Pulang Awal" | "Belum Dikonfirmasi".
 */
export function formatClosingRollCallLabel(
  attendanceStatus: AttendanceStatus,
  stayedUntilEnd: boolean | null,
): string {
  if (attendanceStatus !== "present") {
    return "—";
  }
  if (stayedUntilEnd === true) return "Sampai Selesai";
  if (stayedUntilEnd === false) return "Pulang Awal";
  return "Belum Dikonfirmasi";
}

/**
 * Shared 9-metric attendance aggregator used across Daily Report & Participant Profile.
 * Guarantees 1-to-1 mathematical consistency across all reports and exports.
 */
export function summarizeAttendanceRows(
  rows: ReadonlyArray<AttendanceSummaryRowInput>,
): AttendanceMetricsSummary {
  let present = 0;
  let excused = 0;
  let sick = 0;
  let absent = 0;
  let stayedUntilEnd = 0;
  let leftEarly = 0;
  let unconfirmed = 0;

  for (const row of rows) {
    if (row.attendanceStatus === "present") {
      present += 1;
      if (row.stayedUntilEnd === true) stayedUntilEnd += 1;
      else if (row.stayedUntilEnd === false) leftEarly += 1;
      else unconfirmed += 1;
    } else if (row.attendanceStatus === "excused") {
      excused += 1;
    } else if (row.attendanceStatus === "sick") {
      sick += 1;
    } else {
      absent += 1;
    }
  }

  const totalSessions = rows.length;
  return {
    totalSessions,
    present,
    excused,
    sick,
    absent,
    stayedUntilEnd,
    leftEarly,
    unconfirmed,
    attendanceRate: calculateAttendanceRate(present, totalSessions),
  };
}

/**
 * Computes consistent Daily Report KPIs from any list of DailyReportRow entries.
 */
export function summarizeDailyReportRows(rows: ReadonlyArray<DailyReportRow>): DailyReportSummary {
  const metrics = summarizeAttendanceRows(rows);
  return {
    totalParticipants: metrics.totalSessions,
    present: metrics.present,
    excused: metrics.excused,
    sick: metrics.sick,
    absent: metrics.absent,
    stayedTrue: metrics.stayedUntilEnd,
    stayedFalse: metrics.leftEarly,
    stayedUnconfirmed: metrics.unconfirmed,
    attendanceRate: metrics.attendanceRate,
  };
}

function formatIsoToDdMmYyyy(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

/**
 * Shared pure filter + KPI recomputation for Participant Profile & Attendance History.
 * - `dateFrom` / `dateTo` scope the 9-metric summary AND table/export rows.
 * - `attendanceStatus` / `search` further narrow table/export rows without distorting period KPIs.
 */
export function filterParticipantHistoryRows<T extends ParticipantHistoryFilterableRow>(
  rows: ReadonlyArray<T>,
  filters: ParticipantHistoryFilterCriteria,
): FilteredParticipantHistoryResult<T> {
  const dateFrom = filters.dateFrom?.trim() ?? "";
  const dateTo = filters.dateTo?.trim() ?? "";
  const status = filters.attendanceStatus;
  const q = filters.search?.trim().toLowerCase() ?? "";

  const periodRows =
    dateFrom || dateTo
      ? rows.filter((row) => {
          if (dateFrom && row.sessionDate < dateFrom) return false;
          if (dateTo && row.sessionDate > dateTo) return false;
          return true;
        })
      : [...rows];

  const summary = summarizeAttendanceRows(periodRows);

  if (!status && !q) {
    return {
      periodRows,
      filteredRows: periodRows,
      summary,
    };
  }

  const filteredRows = periodRows.filter((row) => {
    if (status && row.attendanceStatus !== status) return false;
    if (q) {
      const matchesName = row.sessionName.toLowerCase().includes(q);
      const matchesIso = row.sessionDate.toLowerCase().includes(q);
      const matchesDdMmYyyy = formatIsoToDdMmYyyy(row.sessionDate).toLowerCase().includes(q);
      if (!matchesName && !matchesIso && !matchesDdMmYyyy) {
        return false;
      }
    }
    return true;
  });

  return {
    periodRows,
    filteredRows,
    summary,
  };
}

/**
 * Shared pure filter + summary recomputation used by both backend query and instant client-side filtering,
 * guaranteeing that UI table, KPI cards, and PDF/Excel/CSV exports always match active filters 1-to-1.
 */
export function filterDailyReportResult(
  report: DailyReportResult,
  filters: DailyReportActiveFilters,
): DailyReportResult {
  const q = filters.participantSearch?.trim().toLowerCase() ?? "";
  const group = filters.group?.trim() ?? "";
  const village = filters.village?.trim() ?? "";
  const status = filters.attendanceStatus;

  if (!q && !group && !village && !status) {
    return report;
  }

  const filteredRows = report.rows.filter((row) => {
    if (group && row.group !== group) return false;
    if (village && row.village !== village) return false;
    if (status && row.attendanceStatus !== status) return false;
    if (
      q &&
      !row.fullName.toLowerCase().includes(q) &&
      !row.participantId.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });

  return {
    ...report,
    rows: filteredRows,
    summary: summarizeDailyReportRows(filteredRows),
  };
}

/**
 * Normalizes a historical classification field (e.g. Village / Group) without fabricating data.
 * Null, empty, or whitespace-only values remain explicitly unclassified.
 */
export function normalizeClassificationLabel(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : UNCLASSIFIED_LABEL;
}

function parseMonthKey(monthKey: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match?.[1] || !match[2]) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

function formatMonthLabels(monthKey: string): { label: string; fullLabel: string } {
  const parsed = parseMonthKey(monthKey);
  if (!parsed) {
    return { label: monthKey, fullLabel: monthKey };
  }
  const midMonth = new Date(Date.UTC(parsed.year, parsed.month - 1, 15));
  return {
    label: ANALYTICS_MONTH_SHORT_FORMATTER.format(midMonth),
    fullLabel: ANALYTICS_MONTH_FULL_FORMATTER.format(midMonth),
  };
}

/**
 * Generates contiguous YYYY-MM keys between two inclusive month bounds when the span is
 * within `maxContiguousMonths` (default 24). Returns `null` if bounds are invalid or too wide.
 */
export function buildContiguousMonthKeys(
  startMonthKey: string,
  endMonthKey: string,
  maxContiguousMonths = 24,
): string[] | null {
  const start = parseMonthKey(startMonthKey);
  const end = parseMonthKey(endMonthKey);
  if (!start || !end) return null;

  const spanMonths = (end.year - start.year) * 12 + (end.month - start.month) + 1;
  if (spanMonths < 1 || spanMonths > maxContiguousMonths) {
    return null;
  }

  const keys: string[] = [];
  for (let i = 0; i < spanMonths; i += 1) {
    const d = new Date(Date.UTC(start.year, start.month - 1 + i, 1));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    keys.push(`${y}-${m}`);
  }
  return keys;
}

/**
 * Shared pure Analytics aggregator built directly on top of `summarizeAttendanceRows`.
 * Guarantees 1-to-1 mathematical consistency with Daily Report, Monthly Recap, Session History,
 * and Participant Profile across every Completed session and virtual Absent record.
 */
export function aggregateAnalyticsOverview(
  completedSessions: ReadonlyArray<AnalyticsCompletedSessionInput>,
  rows: ReadonlyArray<AnalyticsAttendanceRowInput>,
  options?: { dateFrom?: string | null; dateTo?: string | null },
): {
  summary: AnalyticsSummary;
  monthlyTrends: AnalyticsMonthlyTrendPoint[];
} {
  const overall = summarizeAttendanceRows(rows);
  const uniqueParticipants = new Set(rows.map((r) => r.participantUuid)).size;

  const summary: AnalyticsSummary = {
    completedSessions: completedSessions.length,
    uniqueParticipants,
    totalRecords: overall.totalSessions,
    present: overall.present,
    excused: overall.excused,
    sick: overall.sick,
    absent: overall.absent,
    attendanceRate: overall.attendanceRate,
    closingRollCall: {
      stayedUntilEnd: overall.stayedUntilEnd,
      leftEarly: overall.leftEarly,
      unconfirmed: overall.unconfirmed,
    },
  };

  // Group completed sessions & attendance rows by YYYY-MM
  const sessionCountByMonth = new Map<string, number>();
  const rowsByMonth = new Map<string, AnalyticsAttendanceRowInput[]>();

  for (const s of completedSessions) {
    const monthKey = s.sessionDate.slice(0, 7);
    sessionCountByMonth.set(monthKey, (sessionCountByMonth.get(monthKey) ?? 0) + 1);
  }

  for (const r of rows) {
    const monthKey = r.sessionDate.slice(0, 7);
    const list = rowsByMonth.get(monthKey);
    if (list) {
      list.push(r);
    } else {
      rowsByMonth.set(monthKey, [r]);
    }
  }

  const activeMonthKeys = Array.from(
    new Set([...sessionCountByMonth.keys(), ...rowsByMonth.keys()]),
  ).sort((a, b) => a.localeCompare(b));

  let orderedMonthKeys: string[] = activeMonthKeys;

  const explicitStart = options?.dateFrom ? options.dateFrom.slice(0, 7) : null;
  const explicitEnd = options?.dateTo ? options.dateTo.slice(0, 7) : null;

  if (explicitStart && explicitEnd) {
    const contiguous = buildContiguousMonthKeys(explicitStart, explicitEnd);
    if (contiguous) {
      orderedMonthKeys = contiguous;
    }
  } else if (activeMonthKeys.length >= 2) {
    const first = activeMonthKeys[0];
    const last = activeMonthKeys[activeMonthKeys.length - 1];
    if (first && last) {
      const contiguous = buildContiguousMonthKeys(first, last);
      if (contiguous) {
        orderedMonthKeys = contiguous;
      }
    }
  }

  const monthlyTrends: AnalyticsMonthlyTrendPoint[] = orderedMonthKeys.map((monthKey) => {
    const monthRows = rowsByMonth.get(monthKey) ?? [];
    const metrics = summarizeAttendanceRows(monthRows);
    const { label, fullLabel } = formatMonthLabels(monthKey);
    return {
      monthKey,
      label,
      fullLabel,
      completedSessions: sessionCountByMonth.get(monthKey) ?? 0,
      totalRecords: metrics.totalSessions,
      present: metrics.present,
      excused: metrics.excused,
      sick: metrics.sick,
      absent: metrics.absent,
      attendanceRate: metrics.attendanceRate,
    };
  });

  return {
    summary,
    monthlyTrends,
  };
}

function parseIsoDateUtc(isoDate: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

function formatUtcDateIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function daysInMonthUtc(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function buildCalendarMonthWindow(year: number, month: number): AnalyticsComparisonWindow {
  const normalized = new Date(Date.UTC(year, month - 1, 1));
  const y = normalized.getUTCFullYear();
  const m = normalized.getUTCMonth() + 1;
  const mm = String(m).padStart(2, "0");
  const lastDay = String(daysInMonthUtc(y, m)).padStart(2, "0");
  const monthKey = `${y}-${mm}`;
  return {
    dateFrom: `${monthKey}-01`,
    dateTo: `${monthKey}-${lastDay}`,
    label: formatMonthLabels(monthKey).fullLabel,
  };
}

function formatWindowRangeLabel(dateFrom: string, dateTo: string): string {
  if (dateFrom === dateTo) {
    return formatIsoToDdMmYyyy(dateFrom);
  }
  const start = parseIsoDateUtc(dateFrom);
  const end = parseIsoDateUtc(dateTo);
  if (
    start &&
    end &&
    start.year === end.year &&
    start.month === end.month &&
    start.day === 1 &&
    end.day === daysInMonthUtc(end.year, end.month)
  ) {
    return formatMonthLabels(dateFrom.slice(0, 7)).fullLabel;
  }
  return `${formatIsoToDdMmYyyy(dateFrom)} s/d ${formatIsoToDdMmYyyy(dateTo)}`;
}

/**
 * Resolves the exact current & previous comparison windows for Period-over-Period Analytics:
 * - Closed range (`dateFrom` + `dateTo`):
 *   - Calendar-aligned full-month spans shift back by exact whole calendar months (e.g. 1 mo, 3 mo, 6 mo, 12 mo).
 *   - Partial-month custom spans shift back by the exact same inclusive day duration.
 * - All-time (`!dateFrom && !dateTo`):
 *   - Compares the latest calendar month with Completed sessions against the immediately preceding month.
 * - Open-ended range (only `dateFrom` or only `dateTo`):
 *   - Returns `unavailable` so users never see misleading arbitrary bounds.
 */
export function resolveComparisonPeriods(
  dateFrom: string | null,
  dateTo: string | null,
  latestCompletedSessionDate: string | null,
): AnalyticsComparisonPlan {
  if (dateFrom && dateTo) {
    const start = parseIsoDateUtc(dateFrom);
    const end = parseIsoDateUtc(dateTo);
    if (!start || !end || dateFrom > dateTo) {
      return {
        mode: "unavailable",
        description: "Rentang tanggal tidak valid untuk perbandingan antarperiode.",
        current: null,
        previous: null,
      };
    }

    const isCalendarMonthAligned =
      start.day === 1 && end.day === daysInMonthUtc(end.year, end.month);

    let prevFrom: string;
    let prevTo: string;

    if (isCalendarMonthAligned) {
      const monthSpan = (end.year - start.year) * 12 + (end.month - start.month) + 1;
      const prevStartDate = new Date(Date.UTC(start.year, start.month - 1 - monthSpan, 1));
      const prevEndMonthDate = new Date(Date.UTC(start.year, start.month - 2, 1));
      const prevEndYear = prevEndMonthDate.getUTCFullYear();
      const prevEndMonth = prevEndMonthDate.getUTCMonth() + 1;
      prevFrom = formatUtcDateIso(prevStartDate);
      prevTo = `${prevEndYear}-${String(prevEndMonth).padStart(2, "0")}-${String(daysInMonthUtc(prevEndYear, prevEndMonth)).padStart(2, "0")}`;
    } else {
      const startMs = Date.UTC(start.year, start.month - 1, start.day);
      const endMs = Date.UTC(end.year, end.month - 1, end.day);
      const dayMs = 86_400_000;
      const inclusiveDays = Math.round((endMs - startMs) / dayMs) + 1;
      prevTo = formatUtcDateIso(new Date(startMs - dayMs));
      prevFrom = formatUtcDateIso(new Date(startMs - inclusiveDays * dayMs));
    }

    return {
      mode: "previous_period",
      description: "Membandingkan periode terpilih dengan periode sebelumnya yang setara.",
      current: {
        dateFrom,
        dateTo,
        label: formatWindowRangeLabel(dateFrom, dateTo),
      },
      previous: {
        dateFrom: prevFrom,
        dateTo: prevTo,
        label: formatWindowRangeLabel(prevFrom, prevTo),
      },
    };
  }

  if (!dateFrom && !dateTo) {
    if (!latestCompletedSessionDate) {
      return {
        mode: "unavailable",
        description: "Belum ada Session Selesai untuk dibandingkan antarperiode.",
        current: null,
        previous: null,
      };
    }
    const latestParts = parseIsoDateUtc(latestCompletedSessionDate);
    if (!latestParts) {
      return {
        mode: "unavailable",
        description: "Belum ada Session Selesai untuk dibandingkan antarperiode.",
        current: null,
        previous: null,
      };
    }
    const currentMonth = buildCalendarMonthWindow(latestParts.year, latestParts.month);
    const previousMonth = buildCalendarMonthWindow(latestParts.year, latestParts.month - 1);
    return {
      mode: "latest_vs_previous_month",
      description:
        "Pada mode Semua Periode, perbandingan menampilkan bulan terakhir yang memiliki Session Selesai dibandingkan bulan sebelumnya.",
      current: currentMonth,
      previous: previousMonth,
    };
  }

  return {
    mode: "unavailable",
    description:
      "Tentukan Tanggal Mulai dan Tanggal Akhir untuk membandingkan Attendance Rate antarperiode.",
    current: null,
    previous: null,
  };
}

function buildPeriodSnapshot(
  window: AnalyticsComparisonWindow,
  completedSessionsCount: number,
  rows: ReadonlyArray<AttendanceSummaryRowInput>,
): AnalyticsPeriodSnapshot {
  const metrics = summarizeAttendanceRows(rows);
  return {
    dateFrom: window.dateFrom,
    dateTo: window.dateTo,
    label: window.label,
    completedSessions: completedSessionsCount,
    totalRecords: metrics.totalSessions,
    present: metrics.present,
    excused: metrics.excused,
    sick: metrics.sick,
    absent: metrics.absent,
    attendanceRate: metrics.attendanceRate,
  };
}

/**
 * Pure Period-over-Period comparison aggregator built directly on `summarizeAttendanceRows`.
 * Never divides by zero: if either period has 0 records, `deltaPoints` is `null` (`N/A`).
 */
export function computePeriodComparison(
  plan: AnalyticsComparisonPlan,
  currentCompletedSessions: ReadonlyArray<AnalyticsCompletedSessionInput>,
  currentRows: ReadonlyArray<AttendanceSummaryRowInput>,
  previousCompletedSessions: ReadonlyArray<AnalyticsCompletedSessionInput>,
  previousRows: ReadonlyArray<AttendanceSummaryRowInput>,
): AnalyticsPeriodComparison {
  if (plan.mode === "unavailable" || !plan.current || !plan.previous) {
    return {
      mode: "unavailable",
      description: plan.description,
      current: null,
      previous: null,
      deltaPoints: null,
      direction: "na",
    };
  }

  const current = buildPeriodSnapshot(plan.current, currentCompletedSessions.length, currentRows);
  const previous = buildPeriodSnapshot(
    plan.previous,
    previousCompletedSessions.length,
    previousRows,
  );

  let deltaPoints: number | null = null;
  let direction: AnalyticsPeriodComparison["direction"] = "na";

  if (current.attendanceRate !== null && previous.attendanceRate !== null) {
    const rawDelta = Math.round((current.attendanceRate - previous.attendanceRate) * 10) / 10;
    deltaPoints = Object.is(rawDelta, -0) ? 0 : rawDelta;
    if (deltaPoints > 0) direction = "up";
    else if (deltaPoints < 0) direction = "down";
    else direction = "flat";
  }

  return {
    mode: plan.mode,
    description: plan.description,
    current,
    previous,
    deltaPoints,
    direction,
  };
}

function compareNullableRateDesc(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b - a;
}

function compareNullableRateAsc(a: number | null, b: number | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a - b;
}

/**
 * Aggregates attendance statistics strictly by **Village / Desa** (never Group).
 * Blank/null historical village values are grouped under `"Tidak Terklasifikasi"` without fabricating data.
 */
export function aggregateVillageAnalytics(
  rows: ReadonlyArray<AnalyticsEnrichedRowInput>,
): AnalyticsVillageStat[] {
  const buckets = new Map<
    string,
    {
      village: string;
      filterValue: string;
      isUnclassified: boolean;
      participantIds: Set<string>;
      rows: AnalyticsEnrichedRowInput[];
    }
  >();

  for (const row of rows) {
    const trimmed = row.village?.trim() ?? "";
    const isUnclassified = trimmed.length === 0;
    const village = normalizeClassificationLabel(row.village);
    const filterValue = isUnclassified ? UNCLASSIFIED_FILTER_VALUE : trimmed;

    const existing = buckets.get(filterValue);
    if (existing) {
      existing.participantIds.add(row.participantUuid);
      existing.rows.push(row);
    } else {
      buckets.set(filterValue, {
        village,
        filterValue,
        isUnclassified,
        participantIds: new Set([row.participantUuid]),
        rows: [row],
      });
    }
  }

  const stats: AnalyticsVillageStat[] = [];
  for (const bucket of buckets.values()) {
    const metrics = summarizeAttendanceRows(bucket.rows);
    stats.push({
      village: bucket.village,
      filterValue: bucket.filterValue,
      isUnclassified: bucket.isUnclassified,
      uniqueParticipants: bucket.participantIds.size,
      totalRecords: metrics.totalSessions,
      present: metrics.present,
      excused: metrics.excused,
      sick: metrics.sick,
      absent: metrics.absent,
      attendanceRate: metrics.attendanceRate,
      closingRollCall: {
        stayedUntilEnd: metrics.stayedUntilEnd,
        leftEarly: metrics.leftEarly,
        unconfirmed: metrics.unconfirmed,
      },
    });
  }

  return stats.sort((a, b) => {
    const byRate = compareNullableRateDesc(a.attendanceRate, b.attendanceRate);
    if (byRate !== 0) return byRate;
    if (b.present !== a.present) return b.present - a.present;
    if (b.totalRecords !== a.totalRecords) return b.totalRecords - a.totalRecords;
    if (a.isUnclassified !== b.isUnclassified) return a.isUnclassified ? 1 : -1;
    return a.village.localeCompare(b.village, "id");
  });
}

/**
 * Aggregates per-participant attendance metrics and deterministic Top / Bottom rankings.
 * - Top performers tie-breaker: rate DESC -> present DESC -> totalSessions DESC -> fullName ASC -> participantId ASC.
 * - Needs attention tie-breaker: rate ASC -> absent DESC -> totalSessions DESC -> fullName ASC -> participantId ASC.
 */
export function aggregateParticipantAnalytics(
  rows: ReadonlyArray<AnalyticsEnrichedRowInput>,
  highlightLimit = 5,
): {
  topPerformers: AnalyticsParticipantStat[];
  needsAttention: AnalyticsParticipantStat[];
  all: AnalyticsParticipantStat[];
} {
  const buckets = new Map<
    string,
    {
      participantUuid: string;
      participantId: string;
      fullName: string;
      village: string;
      batch: number;
      participantStatus: ParticipantStatus;
      rows: AnalyticsEnrichedRowInput[];
    }
  >();

  for (const row of rows) {
    const existing = buckets.get(row.participantUuid);
    if (existing) {
      existing.rows.push(row);
    } else {
      buckets.set(row.participantUuid, {
        participantUuid: row.participantUuid,
        participantId: row.participantId,
        fullName: row.fullName,
        village: normalizeClassificationLabel(row.village),
        batch: row.batch,
        participantStatus: row.participantStatus,
        rows: [row],
      });
    }
  }

  const all: AnalyticsParticipantStat[] = [];
  for (const bucket of buckets.values()) {
    const metrics = summarizeAttendanceRows(bucket.rows);
    all.push({
      participantUuid: bucket.participantUuid,
      participantId: bucket.participantId,
      fullName: bucket.fullName,
      village: bucket.village,
      batch: bucket.batch,
      participantStatus: bucket.participantStatus,
      totalSessions: metrics.totalSessions,
      present: metrics.present,
      excused: metrics.excused,
      sick: metrics.sick,
      absent: metrics.absent,
      attendanceRate: metrics.attendanceRate,
      closingRollCall: {
        stayedUntilEnd: metrics.stayedUntilEnd,
        leftEarly: metrics.leftEarly,
        unconfirmed: metrics.unconfirmed,
      },
    });
  }

  all.sort((a, b) => {
    const byRate = compareNullableRateDesc(a.attendanceRate, b.attendanceRate);
    if (byRate !== 0) return byRate;
    if (b.present !== a.present) return b.present - a.present;
    if (b.totalSessions !== a.totalSessions) return b.totalSessions - a.totalSessions;
    const byName = a.fullName.localeCompare(b.fullName, "id");
    if (byName !== 0) return byName;
    return a.participantId.localeCompare(b.participantId, "id");
  });

  const eligible = all.filter((p) => p.totalSessions > 0);
  const topPerformers = eligible.slice(0, highlightLimit);

  const needsAttention = [...eligible]
    .sort((a, b) => {
      const byRate = compareNullableRateAsc(a.attendanceRate, b.attendanceRate);
      if (byRate !== 0) return byRate;
      if (b.absent !== a.absent) return b.absent - a.absent;
      if (b.totalSessions !== a.totalSessions) return b.totalSessions - a.totalSessions;
      const byName = a.fullName.localeCompare(b.fullName, "id");
      if (byName !== 0) return byName;
      return a.participantId.localeCompare(b.participantId, "id");
    })
    .slice(0, highlightLimit);

  return {
    topPerformers,
    needsAttention,
    all,
  };
}
