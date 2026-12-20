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
