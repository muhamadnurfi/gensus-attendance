/**
 * Formats an ISO calendar date string (`YYYY-MM-DD`) into `dd-mm-yyyy`
 * consistently across all GENSUS operational views (Asia/Jakarta).
 */
export function formatDateDdMmYyyy(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) {
    return isoDate;
  }
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

/**
 * Formats nullable session start/end times (`HH:MM:SS` or `null` for historical imports).
 * New sessions always have both times set; historical sessions without official times render cleanly.
 */
export function formatSessionTimeRange(
  startTime: string | null,
  endTime: string | null,
  options: { includeZone?: boolean; emptyLabel?: string } = {},
): string {
  const { includeZone = true, emptyLabel = "Waktu tidak tercatat" } = options;
  if (!startTime || !endTime) {
    return emptyLabel;
  }
  const range = `${startTime.slice(0, 5)}–${endTime.slice(0, 5)}`;
  return includeZone ? `${range} WIB` : range;
}

/**
 * Formats a nullable participant group label for display in tables, cards, and exports.
 */
export function formatGroupDisplay(group: string | null, emptyLabel = "—"): string {
  const trimmed = group?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : emptyLabel;
}
