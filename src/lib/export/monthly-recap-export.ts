import type { Row } from "write-excel-file/browser";
import { formatGroupDisplay } from "@/lib/format-date";
import { formatAttendanceRate } from "@/modules/reports/metrics";
import type { MonthlyRecapResult } from "@/modules/reports/types";

function formatShortStatus(status: "present" | "sick" | "excused" | "absent" | null): string {
  if (status === "present") return "Present";
  if (status === "sick") return "Sick";
  if (status === "excused") return "Excused";
  if (status === "absent") return "Absent";
  return "-";
}

function buildFileSlug(recap: MonthlyRecapResult): string {
  const mm = String(recap.month).padStart(2, "0");
  return `gensus-monthly-recap-${recap.year}-${mm}`;
}

/**
 * Generates an `.xlsx` workbook purely in the browser (0 ms CPU on Cloudflare Workers).
 */
export async function exportMonthlyRecapExcel(recap: MonthlyRecapResult): Promise<void> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");

  const headerRow: Row = [
    { value: "ID Participant", fontWeight: "bold" },
    { value: "Nama Participant", fontWeight: "bold" },
    { value: "Kelompok", fontWeight: "bold" },
    { value: "Desa", fontWeight: "bold" },
    ...recap.sessions.map((s) => ({
      value: `${s.sessionDate} (${s.sessionName})`,
      fontWeight: "bold" as const,
    })),
    { value: "Present", fontWeight: "bold" },
    { value: "Sick", fontWeight: "bold" },
    { value: "Excused", fontWeight: "bold" },
    { value: "Absent", fontWeight: "bold" },
    { value: "Total Session", fontWeight: "bold" },
    { value: "Attendance Rate", fontWeight: "bold" },
  ];

  const bodyRows: Row[] = recap.rows.map((row) => [
    { type: String, value: row.participantId },
    { type: String, value: row.fullName },
    { type: String, value: formatGroupDisplay(row.group, "-") },
    { type: String, value: row.village },
    ...row.cells.map((cell) => ({
      type: String,
      value: formatShortStatus(cell.attendanceStatus),
    })),
    { type: Number, value: row.totalPresent },
    { type: Number, value: row.totalSick },
    { type: Number, value: row.totalExcused },
    { type: Number, value: row.totalAbsent },
    { type: Number, value: row.totalSessions },
    { type: String, value: formatAttendanceRate(row.attendanceRate) },
  ]);

  await writeXlsxFile([headerRow, ...bodyRows], {
    sheet: `Recap ${recap.year}-${String(recap.month).padStart(2, "0")}`,
  }).toFile(`${buildFileSlug(recap)}.xlsx`);
}

/**
 * Generates a landscape A4 PDF report purely in the browser (0 ms CPU on Cloudflare Workers).
 */
export async function exportMonthlyRecapPdf(recap: MonthlyRecapResult): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  // Brand top accent bar (Eco-Tech Deep Forest #2F4B26)
  doc.setFillColor(47, 75, 38);
  doc.rect(0, 0, pageWidth, 8, "F");

  doc.setTextColor(17, 24, 39);
  doc.setFontSize(14);
  doc.text(`GENSUS Attendance System — Rekap Bulanan (${recap.periodLabel})`, 40, 40);
  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);
  doc.text(
    `Total Session Terlaksana: ${recap.summary.completedSessionsCount} | Participant: ${recap.summary.participantsCount} | Attendance Rate Keseluruhan: ${formatAttendanceRate(recap.summary.overallAttendanceRate)}`,
    40,
    56,
  );

  const head = [
    [
      "ID",
      "Nama Participant",
      "Kelompok",
      "Desa",
      ...recap.sessions.map((s) => s.sessionDate.slice(5)),
      "P",
      "S",
      "E",
      "A",
      "Sesi",
      "Rate",
    ],
  ];

  const body = recap.rows.map((row) => [
    row.participantId,
    row.fullName,
    formatGroupDisplay(row.group, "-"),
    row.village,
    ...row.cells.map((cell) => {
      if (cell.attendanceStatus === "present") return "P";
      if (cell.attendanceStatus === "sick") return "S";
      if (cell.attendanceStatus === "excused") return "E";
      if (cell.attendanceStatus === "absent") return "A";
      return "-";
    }),
    String(row.totalPresent),
    String(row.totalSick),
    String(row.totalExcused),
    String(row.totalAbsent),
    String(row.totalSessions),
    formatAttendanceRate(row.attendanceRate),
  ]);

  autoTable(doc, {
    startY: 70,
    head,
    body,
    styles: { fontSize: 8, cellPadding: 4, textColor: [17, 24, 39] },
    headStyles: { fillColor: [47, 75, 38], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [245, 247, 241] },
    margin: { left: 40, right: 40 },
  });

  doc.save(`${buildFileSlug(recap)}.pdf`);
}
