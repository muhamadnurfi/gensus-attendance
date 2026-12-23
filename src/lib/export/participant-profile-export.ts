import type { Row } from "write-excel-file/browser";
import { formatDateDdMmYyyy, formatGroupDisplay } from "@/lib/format-date";
import {
  formatBatchLabel,
  type ParticipantHistoryEntry,
  type ParticipantRecord,
} from "@/modules/participants/types";
import {
  formatAttendanceRate,
  formatClosingRollCallLabel,
  formatDailyAttendanceStatusLabel,
  type ParticipantHistoryFilterCriteria,
} from "@/modules/reports/metrics";
import type { AttendanceMetricsSummary } from "@/modules/reports/types";

export interface ParticipantProfileExportInput {
  participant: ParticipantRecord;
  summary: AttendanceMetricsSummary;
  rows: ReadonlyArray<ParticipantHistoryEntry>;
  filters?: ParticipantHistoryFilterCriteria;
}

export interface ParticipantProfileFlatRow {
  date: string;
  sessionName: string;
  attendanceStatus: string;
  closingRollCallStatus: string;
}

function slugifyText(value: string, maxLength = 32): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength);
  return slug || "participant";
}

export function buildParticipantProfileFileSlug(
  participant: Pick<ParticipantRecord, "participantId" | "fullName">,
  filters?: ParticipantHistoryFilterCriteria,
): string {
  const idPart = slugifyText(participant.participantId, 24);
  const namePart = slugifyText(participant.fullName, 28);
  const datePart =
    filters?.dateFrom || filters?.dateTo
      ? `-${filters.dateFrom || "awal"}-sd-${filters.dateTo || "akhir"}`
      : "";
  return `gensus-participant-profile-${idPart}-${namePart}${datePart}`;
}

export function buildParticipantProfileFilterLabel(
  filters?: ParticipantHistoryFilterCriteria,
): string {
  if (!filters) return "Semua Sesi Selesai";
  const parts: string[] = [];
  if (filters.dateFrom || filters.dateTo) {
    const fromLabel = filters.dateFrom ? formatDateDdMmYyyy(filters.dateFrom) : "Awal";
    const toLabel = filters.dateTo ? formatDateDdMmYyyy(filters.dateTo) : "Terbaru";
    parts.push(`Periode: ${fromLabel} s/d ${toLabel}`);
  }
  if (filters.attendanceStatus) {
    parts.push(`Status: ${formatDailyAttendanceStatusLabel(filters.attendanceStatus)}`);
  }
  if (filters.search?.trim()) {
    parts.push(`Cari: "${filters.search.trim()}"`);
  }
  return parts.length > 0 ? parts.join(" | ") : "Semua Sesi Selesai";
}

export function buildParticipantProfileFlatRows(
  rows: ReadonlyArray<ParticipantHistoryEntry>,
): ParticipantProfileFlatRow[] {
  return rows.map((row) => ({
    date: formatDateDdMmYyyy(row.sessionDate),
    sessionName: row.sessionName,
    attendanceStatus: formatDailyAttendanceStatusLabel(row.attendanceStatus),
    closingRollCallStatus: formatClosingRollCallLabel(row.attendanceStatus, row.stayedUntilEnd),
  }));
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatParticipantActiveLabel(status: ParticipantRecord["status"]): string {
  return status === "active" ? "Aktif" : "Nonaktif";
}

/**
 * Pure RFC-4180 CSV builder with UTF-8 BOM for clean Excel opening and direct unit testing.
 */
export function buildParticipantProfileCsv(input: ParticipantProfileExportInput): string {
  const { participant, summary, rows, filters } = input;
  const flatRows = buildParticipantProfileFlatRows(rows);

  const lines: string[] = [
    ["GENSUS Attendance System — Participant Profile & Attendance History"]
      .map(escapeCsvCell)
      .join(","),
    ["Participant ID", participant.participantId].map(escapeCsvCell).join(","),
    ["Full Name", participant.fullName].map(escapeCsvCell).join(","),
    ["Group", formatGroupDisplay(participant.group, "-")].map(escapeCsvCell).join(","),
    ["Village", participant.village].map(escapeCsvCell).join(","),
    ["Batch", formatBatchLabel(participant.batch)].map(escapeCsvCell).join(","),
    ["Active Status", formatParticipantActiveLabel(participant.status)]
      .map(escapeCsvCell)
      .join(","),
    ["Active Filters", buildParticipantProfileFilterLabel(filters)].map(escapeCsvCell).join(","),
    "",
    [
      "Total Sessions",
      "Present",
      "Excused",
      "Sick",
      "Absent",
      "Attendance Rate",
      "Stayed Until End",
      "Left Early",
      "Unconfirmed",
    ]
      .map(escapeCsvCell)
      .join(","),
    [
      summary.totalSessions,
      summary.present,
      summary.excused,
      summary.sick,
      summary.absent,
      formatAttendanceRate(summary.attendanceRate),
      summary.stayedUntilEnd,
      summary.leftEarly,
      summary.unconfirmed,
    ]
      .map(escapeCsvCell)
      .join(","),
    "",
    ["Date", "Session Name", "Attendance Status", "Closing Roll Call Status"]
      .map(escapeCsvCell)
      .join(","),
    ...flatRows.map((r) =>
      [r.date, r.sessionName, r.attendanceStatus, r.closingRollCallStatus]
        .map(escapeCsvCell)
        .join(","),
    ),
  ];

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function exportParticipantProfileCsv(input: ParticipantProfileExportInput): void {
  const csv = buildParticipantProfileCsv(input);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${buildParticipantProfileFileSlug(input.participant, input.filters)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generates an `.xlsx` workbook purely in the browser (0 ms CPU on Cloudflare Workers).
 */
export async function exportParticipantProfileExcel(
  input: ParticipantProfileExportInput,
): Promise<void> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const { participant, summary, rows, filters } = input;
  const flatRows = buildParticipantProfileFlatRows(rows);

  const sheetRows: Row[] = [
    [
      {
        value: "GENSUS Attendance System — Participant Profile & Attendance History",
        fontWeight: "bold",
      },
    ],
    [{ value: "Participant ID", fontWeight: "bold" }, { value: participant.participantId }],
    [{ value: "Full Name", fontWeight: "bold" }, { value: participant.fullName }],
    [{ value: "Group", fontWeight: "bold" }, { value: formatGroupDisplay(participant.group, "-") }],
    [{ value: "Village", fontWeight: "bold" }, { value: participant.village }],
    [{ value: "Batch", fontWeight: "bold" }, { value: formatBatchLabel(participant.batch) }],
    [
      { value: "Active Status", fontWeight: "bold" },
      { value: formatParticipantActiveLabel(participant.status) },
    ],
    [
      { value: "Active Filters", fontWeight: "bold" },
      { value: buildParticipantProfileFilterLabel(filters) },
    ],
    [],
    [
      { value: "Total Sessions", fontWeight: "bold" },
      { value: "Present", fontWeight: "bold" },
      { value: "Excused", fontWeight: "bold" },
      { value: "Sick", fontWeight: "bold" },
      { value: "Absent", fontWeight: "bold" },
      { value: "Attendance Rate", fontWeight: "bold" },
      { value: "Stayed Until End", fontWeight: "bold" },
      { value: "Left Early", fontWeight: "bold" },
      { value: "Unconfirmed", fontWeight: "bold" },
    ],
    [
      { type: Number, value: summary.totalSessions },
      { type: Number, value: summary.present },
      { type: Number, value: summary.excused },
      { type: Number, value: summary.sick },
      { type: Number, value: summary.absent },
      { type: String, value: formatAttendanceRate(summary.attendanceRate) },
      { type: Number, value: summary.stayedUntilEnd },
      { type: Number, value: summary.leftEarly },
      { type: Number, value: summary.unconfirmed },
    ],
    [],
    [
      { value: "Date", fontWeight: "bold" },
      { value: "Session Name", fontWeight: "bold" },
      { value: "Attendance Status", fontWeight: "bold" },
      { value: "Closing Roll Call Status", fontWeight: "bold" },
    ],
    ...flatRows.map<Row>((r) => [
      { type: String, value: r.date },
      { type: String, value: r.sessionName },
      { type: String, value: r.attendanceStatus },
      { type: String, value: r.closingRollCallStatus },
    ]),
  ];

  const safeSheetName = `Profile ${participant.participantId}`.slice(0, 31);
  await writeXlsxFile(sheetRows, {
    sheet: safeSheetName,
  }).toFile(`${buildParticipantProfileFileSlug(participant, filters)}.xlsx`);
}

/**
 * Generates a print-ready A4 PDF Participant Profile report purely in the browser (0 ms Worker CPU).
 */
export async function exportParticipantProfilePdf(
  input: ParticipantProfileExportInput,
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const { participant, summary, rows, filters } = input;
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 40;
  const totalWidth = pageWidth - marginX * 2;

  // Brand top accent bar (Eco-Tech Deep Forest #2F4B26)
  doc.setFillColor(47, 75, 38);
  doc.rect(0, 0, pageWidth, 8, "F");

  // Report title & participant profile metadata
  doc.setTextColor(17, 24, 39); // #111827
  doc.setFontSize(14.5);
  doc.text("GENSUS — Participant Profile & Attendance History", marginX, 38);

  doc.setFontSize(9.5);
  doc.setTextColor(75, 85, 99); // #4B5563
  doc.text(
    `${participant.participantId} — ${participant.fullName} (${formatParticipantActiveLabel(participant.status)})`,
    marginX,
    56,
  );
  doc.text(
    `Batch: ${formatBatchLabel(participant.batch)}  |  Group: ${formatGroupDisplay(participant.group, "-")}  |  Village: ${participant.village}`,
    marginX,
    70,
  );
  doc.text(`Filter Aktif: ${buildParticipantProfileFilterLabel(filters)}`, marginX, 84);

  // Row 1: 6 Attendance KPI boxes
  const attendanceKpis = [
    { label: "Total Sessions", value: String(summary.totalSessions) },
    { label: "Present", value: String(summary.present) },
    { label: "Excused", value: String(summary.excused) },
    { label: "Sick", value: String(summary.sick) },
    { label: "Absent", value: String(summary.absent) },
    { label: "Attendance Rate", value: formatAttendanceRate(summary.attendanceRate) },
  ];

  const boxGap = 6;
  const row1Y = 98;
  const boxHeight = 40;
  const row1BoxWidth = (totalWidth - boxGap * (attendanceKpis.length - 1)) / attendanceKpis.length;

  attendanceKpis.forEach((kpi, index) => {
    const x = marginX + index * (row1BoxWidth + boxGap);
    doc.setFillColor(241, 243, 236); // #F1F3EC
    doc.setDrawColor(205, 216, 191); // #CDD8BF
    doc.roundedRect(x, row1Y, row1BoxWidth, boxHeight, 4, 4, "FD");
    doc.setFontSize(7.2);
    doc.setTextColor(75, 85, 99);
    doc.text(kpi.label, x + 7, row1Y + 14);
    doc.setFontSize(11.5);
    doc.setTextColor(17, 24, 39);
    doc.text(kpi.value, x + 7, row1Y + 31);
  });

  // Row 2: 3 Closing Roll Call KPI boxes
  const rollCallKpis = [
    { label: "Stayed Until End (Sampai Selesai)", value: String(summary.stayedUntilEnd) },
    { label: "Left Early (Pulang Awal)", value: String(summary.leftEarly) },
    { label: "Unconfirmed (Belum Dikonfirmasi)", value: String(summary.unconfirmed) },
  ];

  const row2Y = row1Y + boxHeight + 8;
  const row2BoxWidth = (totalWidth - boxGap * (rollCallKpis.length - 1)) / rollCallKpis.length;

  rollCallKpis.forEach((kpi, index) => {
    const x = marginX + index * (row2BoxWidth + boxGap);
    doc.setFillColor(245, 247, 241); // #F5F7F1
    doc.setDrawColor(205, 216, 191); // #CDD8BF
    doc.roundedRect(x, row2Y, row2BoxWidth, boxHeight, 4, 4, "FD");
    doc.setFontSize(7.5);
    doc.setTextColor(75, 85, 99);
    doc.text(kpi.label, x + 8, row2Y + 14);
    doc.setFontSize(11.5);
    doc.setTextColor(17, 24, 39);
    doc.text(kpi.value, x + 8, row2Y + 31);
  });

  // Attendance history detail table
  const flatRows = buildParticipantProfileFlatRows(rows);
  autoTable(doc, {
    startY: row2Y + boxHeight + 16,
    head: [["No", "Date", "Session Name", "Attendance Status", "Closing Roll Call Status"]],
    body: flatRows.map((r, index) => [
      String(index + 1),
      r.date,
      r.sessionName,
      r.attendanceStatus,
      r.closingRollCallStatus,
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
      0: { cellWidth: 28, halign: "center" },
      1: { cellWidth: 74 },
      3: { cellWidth: 92 },
      4: { cellWidth: 118 },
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

  doc.save(`${buildParticipantProfileFileSlug(participant, filters)}.pdf`);
}
