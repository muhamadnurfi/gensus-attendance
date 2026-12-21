import type { AttendanceStatus, SessionStatus } from "@/lib/db/schema";
import {
  type ParsedAttendanceScanRow,
  type ParsedMasterParticipant,
  parseAttendanceRealtimeCsv,
  parseMasterParticipantsCsv,
  type RawCsvSource,
} from "./parser";

export interface PlannedHistoricalSession {
  sourceKey: string; // canonical YYYY-MM-DD (Saturday start date for overnight sessions)
  sessionDate: string;
  sessionName: string;
  startTime: null;
  endTime: null;
  status: SessionStatus;
  sourceDates: string[];
  isOvernight: boolean;
}

export interface PlannedAttendanceRecord {
  sourceKey: string; // `${legacyParticipantId}|${sessionDate}`
  legacyParticipantId: string;
  participantId: string; // e.g. GNS-01
  sessionSourceKey: string;
  attendanceStatus: AttendanceStatus;
  stayedUntilEnd: boolean | null;
  sourceScanIds: string[];
  recordedAtIso: string; // Asia/Jakarta timestamp of decisive source row
}

export interface MigrationExceptionEntry {
  category:
    | "ignored_scan"
    | "approved_exception"
    | "overnight_merge"
    | "datang_without_pulang"
    | "master_warning";
  severity: "info" | "warning";
  scanId?: string;
  lineNumber?: number;
  legacyParticipantId?: string;
  sessionDate?: string;
  message: string;
}

export interface PerSessionValidationSummary {
  sessionDate: string;
  sessionName: string;
  isOvernight: boolean;
  enrolled: number;
  noRecord: number;
  present: number;
  presentTrue: number;
  presentFalse: number;
  presentNull: number;
  excused: number;
  sick: number;
  absent: number;
  ignoredScans: number;
}

export interface MigrationValidationPlan {
  sourceFiles: Array<{ path: string; sha256: string; rows: number }>;
  participants: ParsedMasterParticipant[];
  sessions: PlannedHistoricalSession[];
  attendanceRecords: PlannedAttendanceRecord[];
  ignoredScans: Array<{
    scanId: string;
    lineNumber: number;
    legacyParticipantId: string;
    sessionDate: string;
    reason: string;
  }>;
  exceptions: MigrationExceptionEntry[];
  blockingErrors: string[];
  perSessionSummary: PerSessionValidationSummary[];
  summary: {
    masterParticipantsCount: number;
    activeParticipantsCount: number;
    inactiveParticipantsCount: number;
    blankGroupParticipantsCount: number;
    sourceScanRowsCount: number;
    usedScanRowsCount: number;
    ignoredScanRowsCount: number;
    sessionsCount: number;
    validatedAttendanceCount: number;
    noRecordCellsCount: number;
    presentCount: number;
    presentTrueCount: number;
    presentFalseCount: number;
    presentNullCount: number;
    excusedCount: number;
    sickCount: number;
    absentCount: number;
    approvedExceptionsApplied: number;
    blockingErrorsCount: number;
  };
}

/**
 * Approved overnight session date merges (DATA_MIGRATION_PLAN.md Section 2.1 & 7).
 */
const OVERNIGHT_DATE_MERGES: Readonly<Record<string, { targetDate: string; label: string }>> = {
  "2026-08-23": {
    targetDate: "2026-08-22",
    label: "Pertemuan GENSUS (Menginap) - 22–23 Agustus 2026",
  },
  "2026-11-22": {
    targetDate: "2026-11-21",
    label: "Pertemuan GENSUS (Menginap) - 21–22 November 2026",
  },
};

const OVERNIGHT_SESSION_LABELS: Readonly<Record<string, string>> = {
  "2026-08-22": "Pertemuan GENSUS (Menginap) - 22–23 Agustus 2026",
  "2026-11-21": "Pertemuan GENSUS (Menginap) - 21–22 November 2026",
};

/**
 * Approved ignored source scans (misclick rows — kept intact in CSV, logged in exception report & migration_records).
 */
const APPROVED_IGNORED_SCANS: ReadonlyMap<string, string> = new Map([
  [
    "023b199b",
    "Keputusan Exception #2: L697 GNS14 (22/11/2026 07:18:23 Datang | SELESAI ACARA) diabaikan sebagai scan salah klik 10 detik sebelum Pulang.",
  ],
  [
    "68cb905e",
    "Keputusan Exception #3: L314 GNS24 (23/08/2026 08:23:30 Datang | TEPAT WAKTU) diabaikan sebagai scan salah klik 2 menit setelah Pulang.",
  ],
]);

/**
 * Approved 9 "Tanpa Keterangan" scan IDs on 11 & 18 July 2026 -> Absent / NULL (Exception #7).
 */
const APPROVED_TANPA_KETERANGAN_SCAN_IDS: ReadonlySet<string> = new Set([
  "b0d24bfc",
  "4aadc71c",
  "83f7645a",
  "8f21420e",
  "13579524",
  "7c304cdf",
  "d262c62f",
  "c68354f1",
  "853ecee9",
]);

/**
 * Approved exception #1 (GNS16 22/08 arrival logged with "SELESAI ACARA" status) and #6 (GNS12 15/08 orphan Pulang).
 */
const APPROVED_DATANG_SELESAI_SCAN_ID = "98d0efe8";
const APPROVED_ORPHAN_PULANG_SCAN_ID = "902b753f";
const APPROVED_SUNDAY_MANUAL_IZIN_SCAN_ID = "179d36e6";

const INDONESIAN_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

function formatHistoricalSessionName(isoDate: string): string {
  const overnightLabel = OVERNIGHT_SESSION_LABELS[isoDate];
  if (overnightLabel) {
    return overnightLabel;
  }
  const [yyyy = "", mm = "", dd = ""] = isoDate.split("-");
  const monthIdx = Number.parseInt(mm, 10) - 1;
  const monthName = INDONESIAN_MONTHS[monthIdx] ?? mm;
  return `Pertemuan GENSUS - ${dd} ${monthName} ${yyyy}`;
}

export function buildHistoricalMigrationPlan(
  masterSource: RawCsvSource,
  attendanceSource: RawCsvSource,
): MigrationValidationPlan {
  const masterParsed = parseMasterParticipantsCsv(masterSource);
  const attendanceParsed = parseAttendanceRealtimeCsv(attendanceSource);

  const blockingErrors: string[] = [...masterParsed.errors, ...attendanceParsed.errors];
  const exceptions: MigrationExceptionEntry[] = masterParsed.warnings.map((message) => ({
    category: "master_warning",
    severity: "warning",
    message,
  }));

  const masterByLegacyId = new Map<string, ParsedMasterParticipant>(
    masterParsed.participants.map((p) => [p.legacyId, p]),
  );

  // Group scans by canonical session date (after overnight merge) and legacyParticipantId
  const sessionDateBuckets = new Map<
    string,
    {
      sourceDates: Set<string>;
      byParticipant: Map<string, ParsedAttendanceScanRow[]>;
    }
  >();

  for (const scan of attendanceParsed.scans) {
    if (!masterByLegacyId.has(scan.legacyParticipantId)) {
      blockingErrors.push(
        `Attendance L${scan.lineNumber} (${scan.scanId}): ID peserta "${scan.legacyParticipantId}" tidak ditemukan di Master_Peserta.csv.`,
      );
      continue;
    }

    const mergeRule = OVERNIGHT_DATE_MERGES[scan.dateIso];
    const canonicalDate = mergeRule?.targetDate ?? scan.dateIso;

    let bucket = sessionDateBuckets.get(canonicalDate);
    if (!bucket) {
      bucket = { sourceDates: new Set(), byParticipant: new Map() };
      sessionDateBuckets.set(canonicalDate, bucket);
    }
    bucket.sourceDates.add(scan.dateIso);

    let rows = bucket.byParticipant.get(scan.legacyParticipantId);
    if (!rows) {
      rows = [];
      bucket.byParticipant.set(scan.legacyParticipantId, rows);
    }
    rows.push(scan);
  }

  const sessions: PlannedHistoricalSession[] = [];
  const attendanceRecords: PlannedAttendanceRecord[] = [];
  const ignoredScans: MigrationValidationPlan["ignoredScans"] = [];
  const perSessionSummary: PerSessionValidationSummary[] = [];

  let approvedExceptionsApplied = 0;

  for (const sessionDate of [...sessionDateBuckets.keys()].sort()) {
    const bucket = sessionDateBuckets.get(sessionDate);
    if (!bucket) continue;

    const sourceDates = [...bucket.sourceDates].sort();
    const isOvernight = Boolean(OVERNIGHT_SESSION_LABELS[sessionDate]);
    const sessionName = formatHistoricalSessionName(sessionDate);

    if (isOvernight) {
      exceptions.push({
        category: "overnight_merge",
        severity: "info",
        sessionDate,
        message: `Sesi menginap digabung (${sourceDates.join(" + ")}) menjadi 1 Session: "${sessionName}".`,
      });
    }

    sessions.push({
      sourceKey: sessionDate,
      sessionDate,
      sessionName,
      startTime: null,
      endTime: null,
      status: "completed",
      sourceDates,
      isOvernight,
    });

    const stat: PerSessionValidationSummary = {
      sessionDate,
      sessionName,
      isOvernight,
      enrolled: 0,
      noRecord: masterParsed.participants.length - bucket.byParticipant.size,
      present: 0,
      presentTrue: 0,
      presentFalse: 0,
      presentNull: 0,
      excused: 0,
      sick: 0,
      absent: 0,
      ignoredScans: 0,
    };

    for (const [legacyId, allRows] of [...bucket.byParticipant.entries()].sort()) {
      const master = masterByLegacyId.get(legacyId);
      if (!master) continue;

      allRows.sort((a, b) => a.sortKey.localeCompare(b.sortKey));

      const activeRows: ParsedAttendanceScanRow[] = [];
      for (const row of allRows) {
        const ignoreReason = APPROVED_IGNORED_SCANS.get(row.scanId);
        if (ignoreReason) {
          stat.ignoredScans += 1;
          approvedExceptionsApplied += 1;
          ignoredScans.push({
            scanId: row.scanId,
            lineNumber: row.lineNumber,
            legacyParticipantId: legacyId,
            sessionDate,
            reason: ignoreReason,
          });
          exceptions.push({
            category: "ignored_scan",
            severity: "warning",
            scanId: row.scanId,
            lineNumber: row.lineNumber,
            legacyParticipantId: legacyId,
            sessionDate,
            message: ignoreReason,
          });
        } else {
          activeRows.push(row);
        }
      }

      if (activeRows.length === 0) {
        blockingErrors.push(
          `Sesi ${sessionDate} (${legacyId}): tidak ada baris aktif tersisa setelah pengabaian exception.`,
        );
        continue;
      }

      const datangPresent = activeRows.filter(
        (r) =>
          r.tipeAbsen.toLowerCase() === "datang" &&
          (r.statusNormalized === "tepat waktu" || r.statusNormalized === "terlambat"),
      );
      const datangSelesaiApproved = activeRows.filter(
        (r) =>
          r.tipeAbsen.toLowerCase() === "datang" &&
          r.statusNormalized === "selesai acara" &&
          r.scanId === APPROVED_DATANG_SELESAI_SCAN_ID,
      );
      const pulangSelesai = activeRows.filter(
        (r) => r.tipeAbsen.toLowerCase() === "pulang" && r.statusNormalized === "selesai acara",
      );
      const pulangIzin = activeRows.filter(
        (r) => r.tipeAbsen.toLowerCase() === "pulang" && r.statusNormalized === "izin",
      );
      const pulangSakit = activeRows.filter(
        (r) => r.tipeAbsen.toLowerCase() === "pulang" && r.statusNormalized === "sakit",
      );
      const manualIzin = activeRows.filter(
        (r) => r.tipeAbsen.toLowerCase() === "datang" && r.statusNormalized === "izin",
      );
      const manualSakit = activeRows.filter(
        (r) => r.tipeAbsen.toLowerCase() === "datang" && r.statusNormalized === "sakit",
      );
      const tanpaKeteranganApproved = activeRows.filter(
        (r) =>
          r.tipeAbsen.toLowerCase() === "datang" &&
          r.statusNormalized === "tanpa keterangan" &&
          APPROVED_TANPA_KETERANGAN_SCAN_IDS.has(r.scanId),
      );

      const classifiedCount =
        datangPresent.length +
        datangSelesaiApproved.length +
        pulangSelesai.length +
        pulangIzin.length +
        pulangSakit.length +
        manualIzin.length +
        manualSakit.length +
        tanpaKeteranganApproved.length;

      if (classifiedCount !== activeRows.length) {
        const details = activeRows
          .map((r) => `L${r.lineNumber}:${r.scanId}(${r.tipeAbsen}|${r.rawStatus})`)
          .join(", ");
        blockingErrors.push(
          `Sesi ${sessionDate} (${legacyId}): ditemukan kombinasi tipe/status tak terpetakan: ${details}.`,
        );
        continue;
      }

      const datangCount = datangPresent.length + datangSelesaiApproved.length;
      const pulangEarlyCount = pulangIzin.length + pulangSakit.length;
      const manualAbsenceCount =
        manualIzin.length + manualSakit.length + tanpaKeteranganApproved.length;

      // Reject unexpected duplicate same-type scans or conflicting statuses
      if (datangCount > 1 || pulangSelesai.length + pulangEarlyCount > 1) {
        blockingErrors.push(
          `Sesi ${sessionDate} (${legacyId}): duplikasi scan tipe sama (${activeRows.map((r) => r.scanId).join(", ")}).`,
        );
        continue;
      }
      if (
        (datangCount > 0 || pulangSelesai.length > 0 || pulangEarlyCount > 0) &&
        manualAbsenceCount > 0
      ) {
        blockingErrors.push(
          `Sesi ${sessionDate} (${legacyId}): konflik antara scan kehadiran dan input manual izin/sakit/tanpa keterangan.`,
        );
        continue;
      }
      if (pulangSelesai.length > 0 && pulangEarlyCount > 0) {
        blockingErrors.push(
          `Sesi ${sessionDate} (${legacyId}): konflik status Pulang (Selesai Acara vs Izin/Sakit).`,
        );
        continue;
      }
      if (manualAbsenceCount > 1) {
        blockingErrors.push(
          `Sesi ${sessionDate} (${legacyId}): terdapat lebih dari 1 record ketidakhadiran manual.`,
        );
        continue;
      }

      let attendanceStatus: AttendanceStatus;
      let stayedUntilEnd: boolean | null;

      if (datangCount === 1 && pulangSelesai.length === 1) {
        attendanceStatus = "present";
        stayedUntilEnd = true;
        if (datangSelesaiApproved.length === 1) {
          approvedExceptionsApplied += 1;
          exceptions.push({
            category: "approved_exception",
            severity: "info",
            scanId: APPROVED_DATANG_SELESAI_SCAN_ID,
            legacyParticipantId: legacyId,
            sessionDate,
            message:
              "Keputusan Exception #1: GNS16 (22–23 Agu) dipetakan ke Present / TRUE meski label Datang bertulis SELESAI ACARA.",
          });
        }
      } else if (datangCount === 1 && pulangEarlyCount === 1) {
        attendanceStatus = "present";
        stayedUntilEnd = false;
        if (pulangSakit.length === 1) {
          approvedExceptionsApplied += 1;
          exceptions.push({
            category: "approved_exception",
            severity: "info",
            scanId: pulangSakit[0]?.scanId,
            legacyParticipantId: legacyId,
            sessionDate,
            message:
              "Keputusan Exception #5: Pulang + Sakit dengan Datang di sesi sama dipetakan ke Present / FALSE (pulang awal karena sakit).",
          });
        }
      } else if (datangCount === 1) {
        attendanceStatus = "present";
        stayedUntilEnd = null;
        exceptions.push({
          category: "datang_without_pulang",
          severity: "info",
          scanId: activeRows[0]?.scanId,
          legacyParticipantId: legacyId,
          sessionDate,
          message: `Hanya terdapat scan Datang tanpa Pulang pada ${sessionDate} -> Present / NULL (Belum Dikonfirmasi).`,
        });
      } else if (
        pulangSelesai.length === 1 &&
        activeRows.length === 1 &&
        activeRows[0]?.scanId === APPROVED_ORPHAN_PULANG_SCAN_ID
      ) {
        attendanceStatus = "present";
        stayedUntilEnd = true;
        approvedExceptionsApplied += 1;
        exceptions.push({
          category: "approved_exception",
          severity: "info",
          scanId: APPROVED_ORPHAN_PULANG_SCAN_ID,
          legacyParticipantId: legacyId,
          sessionDate,
          message:
            "Keputusan Exception #6: GNS12 (15 Agu) hanya memiliki scan Pulang SELESAI ACARA -> Present / TRUE.",
        });
      } else if (manualIzin.length === 1 && activeRows.length === 1) {
        attendanceStatus = "excused";
        stayedUntilEnd = null;
        if (manualIzin[0]?.scanId === APPROVED_SUNDAY_MANUAL_IZIN_SCAN_ID) {
          approvedExceptionsApplied += 1;
          exceptions.push({
            category: "approved_exception",
            severity: "info",
            scanId: APPROVED_SUNDAY_MANUAL_IZIN_SCAN_ID,
            legacyParticipantId: legacyId,
            sessionDate,
            message:
              "Keputusan Exception #4: GNS06 (23 Agu 06:05 Izin) digabung ke sesi 22–23 Agu -> Excused / NULL.",
          });
        }
      } else if (manualSakit.length === 1 && activeRows.length === 1) {
        attendanceStatus = "sick";
        stayedUntilEnd = null;
      } else if (tanpaKeteranganApproved.length === 1 && activeRows.length === 1) {
        attendanceStatus = "absent";
        stayedUntilEnd = null;
        approvedExceptionsApplied += 1;
        exceptions.push({
          category: "approved_exception",
          severity: "info",
          scanId: tanpaKeteranganApproved[0]?.scanId,
          legacyParticipantId: legacyId,
          sessionDate,
          message: "Keputusan Exception #7: baris Tanpa Keterangan terkonfirmasi -> Absent / NULL.",
        });
      } else {
        blockingErrors.push(
          `Sesi ${sessionDate} (${legacyId}): kombinasi baris tidak dapat direkonsiliasi tanpa asumsi (${activeRows.map((r) => `${r.scanId}:${r.tipeAbsen}|${r.rawStatus}`).join(", ")}).`,
        );
        continue;
      }

      const decisiveRow = activeRows[activeRows.length - 1];
      const recordedAtIso = decisiveRow
        ? `${decisiveRow.dateIso}T${decisiveRow.timeStr}+07:00`
        : `${sessionDate}T13:00:00+07:00`;

      attendanceRecords.push({
        sourceKey: `${legacyId}|${sessionDate}`,
        legacyParticipantId: legacyId,
        participantId: master.participantId,
        sessionSourceKey: sessionDate,
        attendanceStatus,
        stayedUntilEnd,
        sourceScanIds: activeRows.map((r) => r.scanId),
        recordedAtIso,
      });

      stat.enrolled += 1;
      if (attendanceStatus === "present") {
        stat.present += 1;
        if (stayedUntilEnd === true) stat.presentTrue += 1;
        else if (stayedUntilEnd === false) stat.presentFalse += 1;
        else stat.presentNull += 1;
      } else if (attendanceStatus === "excused") {
        stat.excused += 1;
      } else if (attendanceStatus === "sick") {
        stat.sick += 1;
      } else {
        stat.absent += 1;
      }
    }

    perSessionSummary.push(stat);
  }

  const activeParticipantsCount = masterParsed.participants.filter(
    (p) => p.status === "active",
  ).length;
  const inactiveParticipantsCount = masterParsed.participants.length - activeParticipantsCount;
  const blankGroupParticipantsCount = masterParsed.participants.filter(
    (p) => p.group === null,
  ).length;

  const presentCount = attendanceRecords.filter((r) => r.attendanceStatus === "present").length;
  const presentTrueCount = attendanceRecords.filter(
    (r) => r.attendanceStatus === "present" && r.stayedUntilEnd === true,
  ).length;
  const presentFalseCount = attendanceRecords.filter(
    (r) => r.attendanceStatus === "present" && r.stayedUntilEnd === false,
  ).length;
  const presentNullCount = attendanceRecords.filter(
    (r) => r.attendanceStatus === "present" && r.stayedUntilEnd === null,
  ).length;
  const excusedCount = attendanceRecords.filter((r) => r.attendanceStatus === "excused").length;
  const sickCount = attendanceRecords.filter((r) => r.attendanceStatus === "sick").length;
  const absentCount = attendanceRecords.filter((r) => r.attendanceStatus === "absent").length;
  const noRecordCellsCount = perSessionSummary.reduce((sum, s) => sum + s.noRecord, 0);

  return {
    sourceFiles: [
      { path: masterSource.path, sha256: masterSource.sha256, rows: masterSource.rows.length },
      {
        path: attendanceSource.path,
        sha256: attendanceSource.sha256,
        rows: attendanceSource.rows.length,
      },
    ],
    participants: masterParsed.participants,
    sessions,
    attendanceRecords,
    ignoredScans,
    exceptions,
    blockingErrors,
    perSessionSummary,
    summary: {
      masterParticipantsCount: masterParsed.participants.length,
      activeParticipantsCount,
      inactiveParticipantsCount,
      blankGroupParticipantsCount,
      sourceScanRowsCount: attendanceSource.rows.length,
      usedScanRowsCount: attendanceSource.rows.length - ignoredScans.length,
      ignoredScanRowsCount: ignoredScans.length,
      sessionsCount: sessions.length,
      validatedAttendanceCount: attendanceRecords.length,
      noRecordCellsCount,
      presentCount,
      presentTrueCount,
      presentFalseCount,
      presentNullCount,
      excusedCount,
      sickCount,
      absentCount,
      approvedExceptionsApplied,
      blockingErrorsCount: blockingErrors.length,
    },
  };
}
