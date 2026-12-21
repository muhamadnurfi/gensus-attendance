import type { AttendanceStatus } from "@/lib/db/schema";
import type {
  DailyReportActiveFilters,
  DailyReportResult,
  DailyReportRow,
  DailyReportSummary,
} from "./types";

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
 * Shared Daily Report status label formatter for UI & PDF/Excel/CSV exports.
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
 * Computes consistent Daily Report KPIs from any list of DailyReportRow entries.
 */
export function summarizeDailyReportRows(rows: ReadonlyArray<DailyReportRow>): DailyReportSummary {
  let present = 0;
  let excused = 0;
  let sick = 0;
  let absent = 0;
  let stayedTrue = 0;
  let stayedFalse = 0;
  let stayedUnconfirmed = 0;

  for (const row of rows) {
    if (row.attendanceStatus === "present") {
      present += 1;
      if (row.stayedUntilEnd === true) stayedTrue += 1;
      else if (row.stayedUntilEnd === false) stayedFalse += 1;
      else stayedUnconfirmed += 1;
    } else if (row.attendanceStatus === "excused") {
      excused += 1;
    } else if (row.attendanceStatus === "sick") {
      sick += 1;
    } else {
      absent += 1;
    }
  }

  const totalParticipants = rows.length;
  return {
    totalParticipants,
    present,
    excused,
    sick,
    absent,
    stayedTrue,
    stayedFalse,
    stayedUnconfirmed,
    attendanceRate: calculateAttendanceRate(present, totalParticipants),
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
