import type { FileContent, Row, Sheet } from "write-excel-file/browser";
import { formatBatchLabel } from "@/modules/participants/types";
import {
  formatAttendanceRate,
  formatRateDelta,
  UNCLASSIFIED_FILTER_VALUE,
  UNCLASSIFIED_LABEL,
} from "@/modules/reports/metrics";
import type { AnalyticsResult } from "@/modules/reports/types";

export interface AnalyticsExportMonthlyRow {
  monthKey: string;
  fullLabel: string;
  completedSessions: number;
  present: number;
  excused: number;
  sick: number;
  absent: number;
  totalRecords: number;
  attendanceRate: string;
}

export interface AnalyticsExportVillageRow {
  village: string;
  uniqueParticipants: number;
  totalRecords: number;
  present: number;
  excused: number;
  sick: number;
  absent: number;
  attendanceRate: string;
  stayedUntilEnd: number;
  leftEarly: number;
  unconfirmed: number;
}

export interface AnalyticsExportParticipantRow {
  participantId: string;
  fullName: string;
  village: string;
  batch: string;
  participantStatus: string;
  totalSessions: number;
  present: number;
  excused: number;
  sick: number;
  absent: number;
  attendanceRate: string;
  stayedUntilEnd: number;
  leftEarly: number;
  unconfirmed: number;
}

export interface AnalyticsExportPayload {
  periodLabel: string;
  filterSummary: string;
  summary: {
    completedSessions: number;
    uniqueParticipants: number;
    totalRecords: number;
    present: number;
    excused: number;
    sick: number;
    absent: number;
    attendanceRate: string;
    closingRollCall: {
      stayedUntilEnd: number;
      leftEarly: number;
      unconfirmed: number;
    };
  };
  periodComparison: {
    available: boolean;
    description: string;
    currentLabel: string;
    currentRate: string;
    currentSessions: number;
    currentPresent: number;
    currentTotalRecords: number;
    previousLabel: string;
    previousRate: string;
    previousSessions: number;
    previousPresent: number;
    previousTotalRecords: number;
    deltaLabel: string;
    directionLabel: string;
  };
  monthlyRows: AnalyticsExportMonthlyRow[];
  villageRows: AnalyticsExportVillageRow[];
  participantRows: AnalyticsExportParticipantRow[];
}

function slugifySegment(value: string, maxLength = 28): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength);
  return slug || "filter";
}

function formatAppliedVillageLabel(village: string | null): string {
  if (!village) return "Semua Desa";
  if (village === UNCLASSIFIED_FILTER_VALUE) return UNCLASSIFIED_LABEL;
  return village;
}

function formatParticipantStatusLabel(status: "active" | "inactive" | null): string {
  if (status === "active") return "Aktif";
  if (status === "inactive") return "Nonaktif";
  return "Semua Status";
}

function formatComparisonDirectionLabel(
  direction: AnalyticsResult["periodComparison"]["direction"],
): string {
  if (direction === "up") return "Naik";
  if (direction === "down") return "Turun";
  if (direction === "flat") return "Stabil";
  return "Tidak Tersedia";
}

export function buildAnalyticsFileSlug(analytics: AnalyticsResult): string {
  const parts = ["gensus-attendance-analytics"];
  const { dateFrom, dateTo } = analytics.appliedRange;

  if (dateFrom && dateTo) {
    parts.push(`${dateFrom}-sd-${dateTo}`);
  } else if (dateFrom) {
    parts.push(`mulai-${dateFrom}`);
  } else if (dateTo) {
    parts.push(`sampai-${dateTo}`);
  } else {
    parts.push("semua-periode");
  }

  if (analytics.appliedFilters.village) {
    const villageSlug =
      analytics.appliedFilters.village === UNCLASSIFIED_FILTER_VALUE
        ? "tidak-terklasifikasi"
        : slugifySegment(analytics.appliedFilters.village, 24);
    parts.push(`desa-${villageSlug}`);
  }

  if (analytics.appliedFilters.batch !== null) {
    parts.push(`batch-${analytics.appliedFilters.batch}`);
  }

  if (analytics.appliedFilters.participantStatus) {
    parts.push(analytics.appliedFilters.participantStatus === "active" ? "aktif" : "nonaktif");
  }

  return parts.join("-");
}

export function buildAnalyticsFilterSummary(analytics: AnalyticsResult): string {
  const parts = [`Periode: ${analytics.appliedRange.label}`];
  parts.push(`Desa: ${formatAppliedVillageLabel(analytics.appliedFilters.village)}`);
  parts.push(
    analytics.appliedFilters.batch !== null
      ? formatBatchLabel(analytics.appliedFilters.batch)
      : "Batch: Semua Batch",
  );
  parts.push(
    `Status Peserta: ${formatParticipantStatusLabel(analytics.appliedFilters.participantStatus)}`,
  );
  return parts.join(" | ");
}

export function buildAnalyticsExportPayload(analytics: AnalyticsResult): AnalyticsExportPayload {
  const { summary, periodComparison, monthlyTrends, villageStats, participantStats } = analytics;
  const comparisonAvailable =
    periodComparison.mode !== "unavailable" &&
    periodComparison.current !== null &&
    periodComparison.previous !== null;

  return {
    periodLabel: analytics.appliedRange.label,
    filterSummary: buildAnalyticsFilterSummary(analytics),
    summary: {
      completedSessions: summary.completedSessions,
      uniqueParticipants: summary.uniqueParticipants,
      totalRecords: summary.totalRecords,
      present: summary.present,
      excused: summary.excused,
      sick: summary.sick,
      absent: summary.absent,
      attendanceRate: formatAttendanceRate(summary.attendanceRate),
      closingRollCall: {
        stayedUntilEnd: summary.closingRollCall.stayedUntilEnd,
        leftEarly: summary.closingRollCall.leftEarly,
        unconfirmed: summary.closingRollCall.unconfirmed,
      },
    },
    periodComparison: {
      available: comparisonAvailable,
      description: periodComparison.description,
      currentLabel: periodComparison.current?.label ?? "—",
      currentRate: formatAttendanceRate(periodComparison.current?.attendanceRate ?? null),
      currentSessions: periodComparison.current?.completedSessions ?? 0,
      currentPresent: periodComparison.current?.present ?? 0,
      currentTotalRecords: periodComparison.current?.totalRecords ?? 0,
      previousLabel: periodComparison.previous?.label ?? "—",
      previousRate: formatAttendanceRate(periodComparison.previous?.attendanceRate ?? null),
      previousSessions: periodComparison.previous?.completedSessions ?? 0,
      previousPresent: periodComparison.previous?.present ?? 0,
      previousTotalRecords: periodComparison.previous?.totalRecords ?? 0,
      deltaLabel: formatRateDelta(periodComparison.deltaPoints),
      directionLabel: formatComparisonDirectionLabel(periodComparison.direction),
    },
    monthlyRows: monthlyTrends.map((point) => ({
      monthKey: point.monthKey,
      fullLabel: point.fullLabel,
      completedSessions: point.completedSessions,
      present: point.present,
      excused: point.excused,
      sick: point.sick,
      absent: point.absent,
      totalRecords: point.totalRecords,
      attendanceRate: formatAttendanceRate(point.attendanceRate),
    })),
    villageRows: villageStats.map((v) => ({
      village: v.village,
      uniqueParticipants: v.uniqueParticipants,
      totalRecords: v.totalRecords,
      present: v.present,
      excused: v.excused,
      sick: v.sick,
      absent: v.absent,
      attendanceRate: formatAttendanceRate(v.attendanceRate),
      stayedUntilEnd: v.closingRollCall.stayedUntilEnd,
      leftEarly: v.closingRollCall.leftEarly,
      unconfirmed: v.closingRollCall.unconfirmed,
    })),
    participantRows: participantStats.all.map((p) => ({
      participantId: p.participantId,
      fullName: p.fullName,
      village: p.village,
      batch: formatBatchLabel(p.batch),
      participantStatus: formatParticipantStatusLabel(p.participantStatus),
      totalSessions: p.totalSessions,
      present: p.present,
      excused: p.excused,
      sick: p.sick,
      absent: p.absent,
      attendanceRate: formatAttendanceRate(p.attendanceRate),
      stayedUntilEnd: p.closingRollCall.stayedUntilEnd,
      leftEarly: p.closingRollCall.leftEarly,
      unconfirmed: p.closingRollCall.unconfirmed,
    })),
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvLine(cells: ReadonlyArray<string | number>): string {
  return cells.map(escapeCsvCell).join(",");
}

/**
 * Pure RFC-4180 CSV builder with UTF-8 BOM for clean Excel opening and direct unit testing.
 * Keeps Attendance Status and Closing Roll Call strictly separate and respects all active filters.
 */
export function buildAnalyticsCsv(analytics: AnalyticsResult): string {
  const payload = buildAnalyticsExportPayload(analytics);
  const { summary, periodComparison, monthlyRows, villageRows, participantRows } = payload;

  const lines: string[] = [
    toCsvLine(["GENSUS Attendance System — Attendance Analytics"]),
    toCsvLine(["Cakupan Data", "Hanya Session berstatus Selesai"]),
    toCsvLine(["Filter Aktif", payload.filterSummary]),
    "",
    toCsvLine(["RINGKASAN KPI KEHADIRAN"]),
    toCsvLine([
      "Sesi Selesai",
      "Peserta Tercatat",
      "Total Catatan",
      "Present",
      "Excused (Izin)",
      "Sick (Sakit)",
      "Absent",
      "Attendance Rate",
    ]),
    toCsvLine([
      summary.completedSessions,
      summary.uniqueParticipants,
      summary.totalRecords,
      summary.present,
      summary.excused,
      summary.sick,
      summary.absent,
      summary.attendanceRate,
    ]),
    "",
    toCsvLine(["CLOSING ROLL CALL (TERPISAH DARI ATTENDANCE STATUS — HANYA PRESENT)"]),
    toCsvLine(["Sampai Selesai", "Pulang Awal", "Belum Dikonfirmasi"]),
    toCsvLine([
      summary.closingRollCall.stayedUntilEnd,
      summary.closingRollCall.leftEarly,
      summary.closingRollCall.unconfirmed,
    ]),
    "",
    toCsvLine(["PERBANDINGAN ANTARPERIODE"]),
    toCsvLine([
      "Periode Berjalan",
      "Rate Berjalan",
      "Sesi Berjalan",
      "Periode Pembanding",
      "Rate Pembanding",
      "Sesi Pembanding",
      "Perubahan (pp)",
      "Arah",
    ]),
    toCsvLine([
      periodComparison.currentLabel,
      periodComparison.currentRate,
      periodComparison.currentSessions,
      periodComparison.previousLabel,
      periodComparison.previousRate,
      periodComparison.previousSessions,
      periodComparison.deltaLabel,
      periodComparison.directionLabel,
    ]),
    "",
    toCsvLine(["TREN KEHADIRAN BULANAN"]),
    toCsvLine([
      "Kode Bulan",
      "Bulan",
      "Sesi Selesai",
      "Present",
      "Excused",
      "Sick",
      "Absent",
      "Total Catatan",
      "Attendance Rate",
    ]),
    ...monthlyRows.map((m) =>
      toCsvLine([
        m.monthKey,
        m.fullLabel,
        m.completedSessions,
        m.present,
        m.excused,
        m.sick,
        m.absent,
        m.totalRecords,
        m.attendanceRate,
      ]),
    ),
    "",
    toCsvLine(["ANALISIS PER DESA (VILLAGE)"]),
    toCsvLine([
      "Desa (Village)",
      "Peserta Tercatat",
      "Total Catatan",
      "Present",
      "Excused",
      "Sick",
      "Absent",
      "Attendance Rate",
      "Roll Call: Sampai Selesai",
      "Roll Call: Pulang Awal",
      "Roll Call: Belum Dikonfirmasi",
    ]),
    ...villageRows.map((v) =>
      toCsvLine([
        v.village,
        v.uniqueParticipants,
        v.totalRecords,
        v.present,
        v.excused,
        v.sick,
        v.absent,
        v.attendanceRate,
        v.stayedUntilEnd,
        v.leftEarly,
        v.unconfirmed,
      ]),
    ),
    "",
    toCsvLine(["ANALISIS KEHADIRAN PESERTA"]),
    toCsvLine([
      "ID Peserta",
      "Nama Lengkap",
      "Desa (Village)",
      "Batch",
      "Status Peserta",
      "Sesi Selesai",
      "Present",
      "Excused",
      "Sick",
      "Absent",
      "Attendance Rate",
      "Roll Call: Sampai Selesai",
      "Roll Call: Pulang Awal",
      "Roll Call: Belum Dikonfirmasi",
    ]),
    ...participantRows.map((p) =>
      toCsvLine([
        p.participantId,
        p.fullName,
        p.village,
        p.batch,
        p.participantStatus,
        p.totalSessions,
        p.present,
        p.excused,
        p.sick,
        p.absent,
        p.attendanceRate,
        p.stayedUntilEnd,
        p.leftEarly,
        p.unconfirmed,
      ]),
    ),
  ];

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function exportAnalyticsCsv(analytics: AnalyticsResult): void {
  const csv = buildAnalyticsCsv(analytics);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${buildAnalyticsFileSlug(analytics)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Pure multi-sheet builder for `.xlsx` export so worksheet structure and values can be unit-tested.
 */
export function buildAnalyticsExcelSheets(analytics: AnalyticsResult): Sheet<FileContent>[] {
  const payload = buildAnalyticsExportPayload(analytics);
  const { summary, periodComparison, monthlyRows, villageRows, participantRows } = payload;

  const summarySheetRows: Row[] = [
    [{ value: "GENSUS Attendance System — Attendance Analytics", fontWeight: "bold" }],
    [{ value: "Cakupan Data", fontWeight: "bold" }, { value: "Hanya Session berstatus Selesai" }],
    [{ value: "Filter Aktif", fontWeight: "bold" }, { value: payload.filterSummary }],
    [],
    [{ value: "Ringkasan KPI Kehadiran", fontWeight: "bold" }],
    [
      { value: "Sesi Selesai", fontWeight: "bold" },
      { value: "Peserta Tercatat", fontWeight: "bold" },
      { value: "Total Catatan", fontWeight: "bold" },
      { value: "Present", fontWeight: "bold" },
      { value: "Excused (Izin)", fontWeight: "bold" },
      { value: "Sick (Sakit)", fontWeight: "bold" },
      { value: "Absent", fontWeight: "bold" },
      { value: "Attendance Rate", fontWeight: "bold" },
    ],
    [
      { type: Number, value: summary.completedSessions },
      { type: Number, value: summary.uniqueParticipants },
      { type: Number, value: summary.totalRecords },
      { type: Number, value: summary.present },
      { type: Number, value: summary.excused },
      { type: Number, value: summary.sick },
      { type: Number, value: summary.absent },
      { type: String, value: summary.attendanceRate },
    ],
    [],
    [
      {
        value: "Closing Roll Call (Terpisah dari Attendance Status — Hanya Present)",
        fontWeight: "bold",
      },
    ],
    [
      { value: "Sampai Selesai", fontWeight: "bold" },
      { value: "Pulang Awal", fontWeight: "bold" },
      { value: "Belum Dikonfirmasi", fontWeight: "bold" },
    ],
    [
      { type: Number, value: summary.closingRollCall.stayedUntilEnd },
      { type: Number, value: summary.closingRollCall.leftEarly },
      { type: Number, value: summary.closingRollCall.unconfirmed },
    ],
    [],
    [{ value: "Perbandingan Antarperiode", fontWeight: "bold" }],
    [
      { value: "Periode Berjalan", fontWeight: "bold" },
      { value: "Rate Berjalan", fontWeight: "bold" },
      { value: "Sesi Berjalan", fontWeight: "bold" },
      { value: "Periode Pembanding", fontWeight: "bold" },
      { value: "Rate Pembanding", fontWeight: "bold" },
      { value: "Sesi Pembanding", fontWeight: "bold" },
      { value: "Perubahan (pp)", fontWeight: "bold" },
      { value: "Arah", fontWeight: "bold" },
    ],
    [
      { type: String, value: periodComparison.currentLabel },
      { type: String, value: periodComparison.currentRate },
      { type: Number, value: periodComparison.currentSessions },
      { type: String, value: periodComparison.previousLabel },
      { type: String, value: periodComparison.previousRate },
      { type: Number, value: periodComparison.previousSessions },
      { type: String, value: periodComparison.deltaLabel },
      { type: String, value: periodComparison.directionLabel },
    ],
  ];

  const monthlySheetRows: Row[] = [
    [
      { value: "Kode Bulan", fontWeight: "bold" },
      { value: "Bulan", fontWeight: "bold" },
      { value: "Sesi Selesai", fontWeight: "bold" },
      { value: "Present", fontWeight: "bold" },
      { value: "Excused", fontWeight: "bold" },
      { value: "Sick", fontWeight: "bold" },
      { value: "Absent", fontWeight: "bold" },
      { value: "Total Catatan", fontWeight: "bold" },
      { value: "Attendance Rate", fontWeight: "bold" },
    ],
    ...monthlyRows.map<Row>((m) => [
      { type: String, value: m.monthKey },
      { type: String, value: m.fullLabel },
      { type: Number, value: m.completedSessions },
      { type: Number, value: m.present },
      { type: Number, value: m.excused },
      { type: Number, value: m.sick },
      { type: Number, value: m.absent },
      { type: Number, value: m.totalRecords },
      { type: String, value: m.attendanceRate },
    ]),
  ];

  const villageSheetRows: Row[] = [
    [
      { value: "Desa (Village)", fontWeight: "bold" },
      { value: "Peserta Tercatat", fontWeight: "bold" },
      { value: "Total Catatan", fontWeight: "bold" },
      { value: "Present", fontWeight: "bold" },
      { value: "Excused", fontWeight: "bold" },
      { value: "Sick", fontWeight: "bold" },
      { value: "Absent", fontWeight: "bold" },
      { value: "Attendance Rate", fontWeight: "bold" },
      { value: "Sampai Selesai", fontWeight: "bold" },
      { value: "Pulang Awal", fontWeight: "bold" },
      { value: "Belum Dikonfirmasi", fontWeight: "bold" },
    ],
    ...villageRows.map<Row>((v) => [
      { type: String, value: v.village },
      { type: Number, value: v.uniqueParticipants },
      { type: Number, value: v.totalRecords },
      { type: Number, value: v.present },
      { type: Number, value: v.excused },
      { type: Number, value: v.sick },
      { type: Number, value: v.absent },
      { type: String, value: v.attendanceRate },
      { type: Number, value: v.stayedUntilEnd },
      { type: Number, value: v.leftEarly },
      { type: Number, value: v.unconfirmed },
    ]),
  ];

  const participantSheetRows: Row[] = [
    [
      { value: "ID Peserta", fontWeight: "bold" },
      { value: "Nama Lengkap", fontWeight: "bold" },
      { value: "Desa (Village)", fontWeight: "bold" },
      { value: "Batch", fontWeight: "bold" },
      { value: "Status Peserta", fontWeight: "bold" },
      { value: "Sesi Selesai", fontWeight: "bold" },
      { value: "Present", fontWeight: "bold" },
      { value: "Excused", fontWeight: "bold" },
      { value: "Sick", fontWeight: "bold" },
      { value: "Absent", fontWeight: "bold" },
      { value: "Attendance Rate", fontWeight: "bold" },
      { value: "Sampai Selesai", fontWeight: "bold" },
      { value: "Pulang Awal", fontWeight: "bold" },
      { value: "Belum Dikonfirmasi", fontWeight: "bold" },
    ],
    ...participantRows.map<Row>((p) => [
      { type: String, value: p.participantId },
      { type: String, value: p.fullName },
      { type: String, value: p.village },
      { type: String, value: p.batch },
      { type: String, value: p.participantStatus },
      { type: Number, value: p.totalSessions },
      { type: Number, value: p.present },
      { type: Number, value: p.excused },
      { type: Number, value: p.sick },
      { type: Number, value: p.absent },
      { type: String, value: p.attendanceRate },
      { type: Number, value: p.stayedUntilEnd },
      { type: Number, value: p.leftEarly },
      { type: Number, value: p.unconfirmed },
    ]),
  ];

  return [
    { sheet: "Ringkasan", data: summarySheetRows },
    { sheet: "Tren Bulanan", data: monthlySheetRows },
    { sheet: "Per Desa", data: villageSheetRows },
    { sheet: "Peserta", data: participantSheetRows },
  ];
}

/**
 * Generates a multi-sheet `.xlsx` workbook purely in the browser (0 ms CPU on Cloudflare Workers).
 */
export async function exportAnalyticsExcel(analytics: AnalyticsResult): Promise<void> {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const sheets = buildAnalyticsExcelSheets(analytics);
  await writeXlsxFile(sheets).toFile(`${buildAnalyticsFileSlug(analytics)}.xlsx`);
}

interface JsPdfWithAutoTable {
  lastAutoTable?: { finalY: number };
}

/**
 * Generates a print-ready landscape A4 PDF Analytics report purely in the browser (0 ms Worker CPU).
 */
export async function exportAnalyticsPdf(analytics: AnalyticsResult): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const payload = buildAnalyticsExportPayload(analytics);
  const { summary, periodComparison, monthlyRows, villageRows, participantRows } = payload;

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 36;
  const totalWidth = pageWidth - marginX * 2;
  const boxGap = 6;

  // Brand top accent bar (Eco-Tech Deep Forest #2F4B26)
  doc.setFillColor(47, 75, 38);
  doc.rect(0, 0, pageWidth, 8, "F");

  // Header & active filter metadata
  doc.setTextColor(17, 24, 39); // #111827
  doc.setFontSize(15);
  doc.text("GENSUS Attendance System — Attendance Analytics", marginX, 36);

  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99); // #4B5563
  doc.text(`Filter Aktif: ${payload.filterSummary}`, marginX, 52);
  doc.text(
    `Cakupan: Hanya Session berstatus Selesai  |  Peserta Tercatat: ${summary.uniqueParticipants}  |  Total Catatan: ${summary.totalRecords}`,
    marginX,
    65,
  );

  // Row 1: 6 Attendance KPI boxes
  const attendanceKpis = [
    { label: "Sesi Selesai", value: String(summary.completedSessions) },
    { label: "Attendance Rate", value: summary.attendanceRate },
    { label: "Present", value: String(summary.present) },
    { label: "Excused (Izin)", value: String(summary.excused) },
    { label: "Sick (Sakit)", value: String(summary.sick) },
    { label: "Absent", value: String(summary.absent) },
  ];

  const row1Y = 78;
  const boxHeight = 38;
  const row1BoxWidth = (totalWidth - boxGap * (attendanceKpis.length - 1)) / attendanceKpis.length;

  attendanceKpis.forEach((kpi, index) => {
    const x = marginX + index * (row1BoxWidth + boxGap);
    doc.setFillColor(241, 243, 236); // #F1F3EC
    doc.setDrawColor(205, 216, 191); // #CDD8BF
    doc.roundedRect(x, row1Y, row1BoxWidth, boxHeight, 4, 4, "FD");
    doc.setFontSize(7.5);
    doc.setTextColor(75, 85, 99);
    doc.text(kpi.label, x + 8, row1Y + 13);
    doc.setFontSize(12);
    doc.setTextColor(17, 24, 39);
    doc.text(kpi.value, x + 8, row1Y + 29);
  });

  // Row 2: Closing Roll Call (separate) + Period-over-Period Comparison
  const row2Y = row1Y + boxHeight + 8;
  const secondaryBoxes = [
    {
      label: "Roll Call — Sampai Selesai",
      value: String(summary.closingRollCall.stayedUntilEnd),
    },
    {
      label: "Roll Call — Pulang Awal",
      value: String(summary.closingRollCall.leftEarly),
    },
    {
      label: "Roll Call — Belum Konfirmasi",
      value: String(summary.closingRollCall.unconfirmed),
    },
    {
      label: `Periode Berjalan (${periodComparison.currentLabel})`,
      value: periodComparison.currentRate,
    },
    {
      label: `Periode Pembanding (${periodComparison.previousLabel})`,
      value: periodComparison.previousRate,
    },
    {
      label: `Perubahan (${periodComparison.directionLabel})`,
      value: periodComparison.deltaLabel,
    },
  ];
  const row2BoxWidth = (totalWidth - boxGap * (secondaryBoxes.length - 1)) / secondaryBoxes.length;

  secondaryBoxes.forEach((box, index) => {
    const x = marginX + index * (row2BoxWidth + boxGap);
    doc.setFillColor(245, 247, 241); // #F5F7F1
    doc.setDrawColor(205, 216, 191);
    doc.roundedRect(x, row2Y, row2BoxWidth, boxHeight, 4, 4, "FD");
    doc.setFontSize(6.8);
    doc.setTextColor(75, 85, 99);
    doc.text(box.label.slice(0, 32), x + 7, row2Y + 13);
    doc.setFontSize(11);
    doc.setTextColor(17, 24, 39);
    doc.text(box.value, x + 7, row2Y + 29);
  });

  let cursorY = row2Y + boxHeight + 18;

  const ensureSectionSpace = (neededHeight: number) => {
    if (cursorY + neededHeight > pageHeight - 40) {
      doc.addPage();
      cursorY = 38;
    }
  };

  const getLastTableY = (): number =>
    (doc as unknown as JsPdfWithAutoTable).lastAutoTable?.finalY ?? cursorY;

  // Section 1: Monthly Trends
  ensureSectionSpace(70);
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text("1. Tren Kehadiran Bulanan", marginX, cursorY);

  autoTable(doc, {
    startY: cursorY + 6,
    head: [
      [
        "Bulan",
        "Kode",
        "Sesi Selesai",
        "Present",
        "Excused",
        "Sick",
        "Absent",
        "Total Catatan",
        "Attendance Rate",
      ],
    ],
    body:
      monthlyRows.length > 0
        ? monthlyRows.map((m) => [
            m.fullLabel,
            m.monthKey,
            String(m.completedSessions),
            String(m.present),
            String(m.excused),
            String(m.sick),
            String(m.absent),
            String(m.totalRecords),
            m.attendanceRate,
          ])
        : [
            [
              "Tidak ada Session Selesai pada periode terpilih",
              "—",
              "0",
              "0",
              "0",
              "0",
              "0",
              "0",
              "N/A",
            ],
          ],
    styles: { fontSize: 8, cellPadding: 4, textColor: [17, 24, 39] },
    headStyles: { fillColor: [47, 75, 38], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [245, 247, 241] },
    margin: { left: marginX, right: marginX },
  });

  cursorY = getLastTableY() + 18;

  // Section 2: Village / Desa Analytics
  ensureSectionSpace(70);
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text("2. Analisis per Desa (Village)", marginX, cursorY);

  autoTable(doc, {
    startY: cursorY + 6,
    head: [
      [
        "Desa (Village)",
        "Peserta",
        "Catatan",
        "Present",
        "Excused",
        "Sick",
        "Absent",
        "Rate",
        "Sampai Selesai",
        "Pulang Awal",
        "Blm Konfirmasi",
      ],
    ],
    body:
      villageRows.length > 0
        ? villageRows.map((v) => [
            v.village,
            String(v.uniqueParticipants),
            String(v.totalRecords),
            String(v.present),
            String(v.excused),
            String(v.sick),
            String(v.absent),
            v.attendanceRate,
            String(v.stayedUntilEnd),
            String(v.leftEarly),
            String(v.unconfirmed),
          ])
        : [
            [
              "Belum ada data kehadiran per Desa pada filter ini",
              "0",
              "0",
              "0",
              "0",
              "0",
              "0",
              "N/A",
              "0",
              "0",
              "0",
            ],
          ],
    styles: { fontSize: 8, cellPadding: 4, textColor: [17, 24, 39] },
    headStyles: { fillColor: [47, 75, 38], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [245, 247, 241] },
    margin: { left: marginX, right: marginX },
  });

  cursorY = getLastTableY() + 18;

  // Section 3: Participant Analytics
  ensureSectionSpace(70);
  doc.setFontSize(10.5);
  doc.setTextColor(17, 24, 39);
  doc.text("3. Analisis Kehadiran Peserta", marginX, cursorY);

  autoTable(doc, {
    startY: cursorY + 6,
    head: [
      [
        "No",
        "ID",
        "Nama Lengkap",
        "Desa (Village)",
        "Batch",
        "Status",
        "Sesi",
        "P",
        "E",
        "S",
        "A",
        "Rate",
        "Roll Call (Selesai/Awal/Blm)",
      ],
    ],
    body:
      participantRows.length > 0
        ? participantRows.map((p, index) => [
            String(index + 1),
            p.participantId,
            p.fullName,
            p.village,
            p.batch,
            p.participantStatus,
            String(p.totalSessions),
            String(p.present),
            String(p.excused),
            String(p.sick),
            String(p.absent),
            p.attendanceRate,
            `${p.stayedUntilEnd}/${p.leftEarly}/${p.unconfirmed}`,
          ])
        : [
            [
              "—",
              "—",
              "Tidak ada peserta pada filter ini",
              "—",
              "—",
              "—",
              "0",
              "0",
              "0",
              "0",
              "0",
              "N/A",
              "0/0/0",
            ],
          ],
    styles: { fontSize: 7.5, cellPadding: 3.5, textColor: [17, 24, 39] },
    headStyles: { fillColor: [47, 75, 38], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [245, 247, 241] },
    columnStyles: {
      0: { cellWidth: 24, halign: "center" },
      1: { cellWidth: 48 },
      6: { halign: "right" },
      7: { halign: "right" },
      8: { halign: "right" },
      9: { halign: "right" },
      10: { halign: "right" },
      11: { halign: "right" },
    },
    margin: { left: marginX, right: marginX },
  });

  // Page footers across all generated pages
  const totalPages = doc.getNumberOfPages();
  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
    doc.setPage(pageNumber);
    doc.setFontSize(7.5);
    doc.setTextColor(120);
    doc.text(
      `Dicetak dari GENSUS Attendance System — Halaman ${pageNumber} dari ${totalPages}`,
      marginX,
      pageHeight - 18,
    );
  }

  doc.save(`${buildAnalyticsFileSlug(analytics)}.pdf`);
}
