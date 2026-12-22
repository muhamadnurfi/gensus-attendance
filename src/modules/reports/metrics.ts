import type { AttendanceStatus } from "@/lib/db/schema";
import type {
  AttendanceMetricsSummary,
  DailyReportActiveFilters,
  DailyReportResult,
  DailyReportRow,
  DailyReportSummary,
} from "./types";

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
