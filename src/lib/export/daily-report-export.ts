import type { Row } from "write-excel-file/browser";
import { formatDateDdMmYyyy, formatGroupDisplay, formatSessionTimeRange } from "@/lib/format-date";
import {
  formatAttendanceRate,
  formatDailyAttendanceStatusLabel,
  formatDailyStayedLabel,
} from "@/modules/reports/metrics";
import type { DailyReportActiveFilters, DailyReportResult } from "@/modules/reports/types";

export interface DailyReportFlatRow {
  participantId: string;
  fullName: string;
  group: string;
  village: string;
  attendanceStatus: string;
  stayedUntilEnd: string;
}

function slugifySessionName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug || "sesi";
}

export function buildDailyReportFileSlug(report: DailyReportResult): string {
  const sessionPart = report.selectedSession
    ? `-${slugifySessionName(report.selectedSession.sessionName)}`
    : "";
  return `gensus-laporan-harian-${report.date}${sessionPart}`;
}

export function buildActiveFilterLabel(filters?: DailyReportActiveFilters): string {
  if (!filters) return "Semua Peserta";
  const parts: string[] = [];
  if (filters.participantSearch?.trim()) {
    parts.push(`Cari: "${filters.participantSearch.trim()}"`);
  }
  if (filters.group?.trim()) {
    parts.push(`Kelompok: ${filters.group.trim()}`);
  }
  if (filters.village?.trim()) {
    parts.push(`Desa: ${filters.village.trim()}`);
  }
  if (filters.attendanceStatus) {
    parts.push(`Status: ${formatDailyAttendanceStatusLabel(filters.attendanceStatus)}`);
  }
  return parts.length > 0 ? parts.join(" | ") : "Semua Peserta";
}

export function buildDailyReportFlatRows(report: DailyReportResult): DailyReportFlatRow[] {
  return report.rows.map((row) => ({
    participantId: row.participantId,
    fullName: row.fullName,
    group: formatGroupDisplay(row.group, "-"),
    village: row.village,
    attendanceStatus: formatDailyAttendanceStatusLabel(row.attendanceStatus),
    stayedUntilEnd: formatDailyStayedLabel(row.attendanceStatus, row.stayedUntilEnd),
  }));
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Pure RFC-4180 CSV builder with UTF-8 BOM for clean Excel opening and direct unit testing.
 */
export function buildDailyReportCsv(
  report: DailyReportResult,
  activeFilters?: DailyReportActiveFilters,
): string {
  const sessionName = report.selectedSession?.sessionName ?? "Tidak ada sesi";
  const sessionTime = report.selectedSession
    ? formatSessionTimeRange(report.selectedSession.startTime, report.selectedSession.endTime)
    : "-";
  const flatRows = buildDailyReportFlatRows(report);

  const lines: string[] = [
    ["Laporan Harian Kehadiran GENSUS"].map(escapeCsvCell).join(","),
    ["Tanggal", `${report.dateLabel} (${formatDateDdMmYyyy(report.date)})`]
      .map(escapeCsvCell)
      .join(","),
    ["Sesi", sessionName].map(escapeCsvCell).join(","),
    ["Waktu", sessionTime].map(escapeCsvCell).join(","),
    ["Filter Aktif", buildActiveFilterLabel(activeFilters)].map(escapeCsvCell).join(","),
    "",
    ["Total Peserta", "Hadir", "Izin", "Sakit", "Absent", "Persentase Kehadiran"]
      .map(escapeCsvCell)
      .join(","),
    [
      report.summary.totalParticipants,
      report.summary.present,
      report.summary.excused,
      report.summary.sick,
      report.summary.absent,
      formatAttendanceRate(report.summary.attendanceRate),
    ]
      .map(escapeCsvCell)
      .join(","),
    "",
    ["ID Peserta", "Nama Peserta", "Kelompok", "Desa", "Status Kehadiran", "Stayed Until the End"]
      .map(escapeCsvCell)
      .join(","),
    ...flatRows.map((r) =>
      [r.participantId, r.fullName, r.group, r.village, r.attendanceStatus, r.stayedUntilEnd]
        .map(escapeCsvCell)
        .join(","),
    ),
  ];

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function exportDailyReportCsv(
  report: DailyReportResult,
  activeFilters?: DailyReportActiveFilters,
): void {
  const csv = buildDailyReportCsv(report, activeFilters);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${buildDailyReportFileSlug(report)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generates an `.xlsx` workbook purely in the browser (0 ms CPU on Cloudflare Workers).
 */
export async function exportDailyReportExcel(
  report: DailyReportResult,
  activeFilters?: DailyReportActiveFilters,
): Promise<void> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const sessionName = report.selectedSession?.sessionName ?? "Tidak ada sesi";
  const sessionTime = report.selectedSession
    ? formatSessionTimeRange(report.selectedSession.startTime, report.selectedSession.endTime)
    : "-";
  const flatRows = buildDailyReportFlatRows(report);

  const rows: Row[] = [
    [{ value: "GENSUS Attendance System — Laporan Harian", fontWeight: "bold" }],
    [
      { value: "Tanggal", fontWeight: "bold" },
      { value: `${report.dateLabel} (${formatDateDdMmYyyy(report.date)})` },
    ],
    [{ value: "Sesi", fontWeight: "bold" }, { value: `${sessionName} (${sessionTime})` }],
    [
      { value: "Filter Aktif", fontWeight: "bold" },
      { value: buildActiveFilterLabel(activeFilters) },
    ],
    [],
    [
      { value: "Total Peserta", fontWeight: "bold" },
      { value: "Hadir", fontWeight: "bold" },
      { value: "Izin", fontWeight: "bold" },
      { value: "Sakit", fontWeight: "bold" },
      { value: "Absent", fontWeight: "bold" },
      { value: "Persentase Kehadiran", fontWeight: "bold" },
    ],
    [
      { type: Number, value: report.summary.totalParticipants },
      { type: Number, value: report.summary.present },
      { type: Number, value: report.summary.excused },
      { type: Number, value: report.summary.sick },
      { type: Number, value: report.summary.absent },
      { type: String, value: formatAttendanceRate(report.summary.attendanceRate) },
    ],
    [],
    [
      { value: "ID Peserta", fontWeight: "bold" },
      { value: "Nama Peserta", fontWeight: "bold" },
      { value: "Kelompok", fontWeight: "bold" },
      { value: "Desa", fontWeight: "bold" },
      { value: "Status Kehadiran", fontWeight: "bold" },
      { value: "Stayed Until the End", fontWeight: "bold" },
    ],
    ...flatRows.map<Row>((r) => [
      { type: String, value: r.participantId },
      { type: String, value: r.fullName },
      { type: String, value: r.group },
      { type: String, value: r.village },
      { type: String, value: r.attendanceStatus },
      { type: String, value: r.stayedUntilEnd },
    ]),
  ];

  await writeXlsxFile(rows, {
    sheet: `Harian ${report.date}`,
  }).toFile(`${buildDailyReportFileSlug(report)}.xlsx`);
}

/**
 * Generates a print-ready A4 PDF Daily Report purely in the browser (0 ms CPU on Cloudflare Workers).
 */
export async function exportDailyReportPdf(
  report: DailyReportResult,
  activeFilters?: DailyReportActiveFilters,
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 40;
  const sessionName = report.selectedSession?.sessionName ?? "Tidak ada sesi";
  const sessionTime = report.selectedSession
    ? formatSessionTimeRange(report.selectedSession.startTime, report.selectedSession.endTime)
    : "-";

  // Brand top accent bar (Eco-Tech Deep Forest #2F4B26)
  doc.setFillColor(47, 75, 38);
  doc.rect(0, 0, pageWidth, 8, "F");

  // Report title & session metadata
  doc.setTextColor(17, 24, 39); // #111827
  doc.setFontSize(15);
  doc.text("GENSUS Attendance System — Laporan Harian", marginX, 40);

  doc.setFontSize(9.5);
  doc.setTextColor(75, 85, 99); // #4B5563
  doc.text(`Tanggal: ${report.dateLabel} (${formatDateDdMmYyyy(report.date)})`, marginX, 58);
  doc.text(`Sesi: ${sessionName}  |  Waktu: ${sessionTime}`, marginX, 72);
  doc.text(`Filter Aktif: ${buildActiveFilterLabel(activeFilters)}`, marginX, 86);

  // Summary statistics block (6 KPI boxes)
  const kpis = [
    { label: "Total Peserta", value: String(report.summary.totalParticipants) },
    { label: "Hadir", value: String(report.summary.present) },
    { label: "Izin", value: String(report.summary.excused) },
    { label: "Sakit", value: String(report.summary.sick) },
    { label: "Absent", value: String(report.summary.absent) },
    { label: "Kehadiran", value: formatAttendanceRate(report.summary.attendanceRate) },
  ];

  const boxGap = 6;
  const totalWidth = pageWidth - marginX * 2;
  const boxWidth = (totalWidth - boxGap * (kpis.length - 1)) / kpis.length;
  const boxY = 100;
  const boxHeight = 42;

  kpis.forEach((kpi, index) => {
    const x = marginX + index * (boxWidth + boxGap);
    doc.setFillColor(241, 243, 236); // #F1F3EC
    doc.setDrawColor(205, 216, 191); // #CDD8BF
    doc.roundedRect(x, boxY, boxWidth, boxHeight, 4, 4, "FD");
    doc.setFontSize(7.5);
    doc.setTextColor(75, 85, 99);
    doc.text(kpi.label, x + 8, boxY + 15);
    doc.setFontSize(12);
    doc.setTextColor(17, 24, 39);
    doc.text(kpi.value, x + 8, boxY + 32);
  });

  // Participant detail table
  const flatRows = buildDailyReportFlatRows(report);
  autoTable(doc, {
    startY: boxY + boxHeight + 16,
    head: [
      ["No", "ID", "Nama Peserta", "Kelompok", "Desa", "Status Kehadiran", "Stayed Until the End"],
    ],
    body: flatRows.map((r, index) => [
      String(index + 1),
      r.participantId,
      r.fullName,
      r.group,
      r.village,
      r.attendanceStatus,
      r.stayedUntilEnd,
    ]),
    styles: {
      fontSize: 8.5,
      cellPadding: 5,
      textColor: [17, 24, 39],
    },
    headStyles: {
      fillColor: [47, 75, 38],
      textColor: 255,
      fontStyle: "bold",
    },
    alternateRowStyles: {
      fillColor: [245, 247, 241],
    },
    columnStyles: {
      0: { cellWidth: 26, halign: "center" },
      1: { cellWidth: 52 },
      5: { cellWidth: 82 },
      6: { cellWidth: 94 },
    },
    margin: { left: marginX, right: marginX },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(7.5);
      doc.setTextColor(120);
      doc.text(
        `Dicetak dari GENSUS Attendance System — Halaman ${data.pageNumber} dari ${pageCount}`,
        marginX,
        doc.internal.pageSize.getHeight() - 20,
      );
    },
  });

  doc.save(`${buildDailyReportFileSlug(report)}.pdf`);
}
