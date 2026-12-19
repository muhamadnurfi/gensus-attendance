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
