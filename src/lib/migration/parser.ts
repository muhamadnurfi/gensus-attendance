import crypto from "node:crypto";
import fs from "node:fs";
import type { ParticipantStatus } from "@/lib/db/schema";

export interface RawCsvSource {
  path: string;
  bytes: number;
  sha256: string;
  header: string[];
  rows: string[][];
}

export interface ParsedMasterParticipant {
  lineNumber: number;
  legacyId: string;
  participantId: string;
  fullName: string;
  group: string | null;
  village: string;
  batch: number;
  status: ParticipantStatus;
  warnings: string[];
}

export interface ParsedAttendanceScanRow {
  lineNumber: number;
  scanId: string;
  legacyParticipantId: string;
  name: string;
  village: string;
  dateIso: string;
  timeStr: string;
  sortKey: string;
  rawStatus: string;
  statusNormalized: string;
  tipeAbsen: string;
}

export const EXPECTED_MASTER_HEADER = [
  "legacy_id",
  "participant_id",
  "full_name",
  "group_name",
  "village",
  "batch",
  "status",
] as const;

export const EXPECTED_ATTENDANCE_HEADER = [
  "ID_Scan",
  "ID_Peserta",
  "Nama_Murid",
  "Desa",
  "Waktu_Masuk",
  "Status_Kehadiran",
  "Tanggal",
  "Tipe_Absen",
] as const;

const LEGACY_ID_PATTERN = /^GNS0*([1-9]\d*)$/i;
const PUBLIC_PARTICIPANT_ID_PATTERN = /^GNS-(?:0[1-9]|[1-9]\d+)$/;

/**
 * RFC 4180 compliant CSV parser (handles quoted commas, escaped quotes, CRLF/LF, and UTF-8 BOM).
 */
export function parseCsvText(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i++;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

/**
 * Reads a CSV file strictly read-only and computes its SHA-256 digest for audit lineage.
 */
export function readSourceCsv(filePath: string): RawCsvSource {
  const buffer = fs.readFileSync(filePath);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const allRows = parseCsvText(buffer.toString("utf8"));
  const header = (allRows[0] ?? []).map((cell) => cell.trim());
  const rows = allRows.slice(1).filter((r) => !(r.length === 1 && (r[0] ?? "").trim() === ""));

  return {
    path: filePath,
    bytes: buffer.length,
    sha256,
    header,
    rows,
  };
}

function parseBatchValue(raw: string): number | null {
  const trimmed = raw.trim();
  const match = /^(?:batch\s*)?([1-9]\d*)$/i.exec(trimmed);
  if (!match?.[1]) {
    return null;
  }
  const num = Number.parseInt(match[1], 10);
  return Number.isInteger(num) && num >= 1 && num <= 999 ? num : null;
}

function parseParticipantStatusValue(raw: string): ParticipantStatus | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === "aktif" || normalized === "active") return "active";
  if (normalized === "nonaktif" || normalized === "inactive") return "inactive";
  return null;
}

export function deriveExpectedParticipantId(legacyId: string): string | null {
  const match = LEGACY_ID_PATTERN.exec(legacyId.trim());
  if (!match?.[1]) return null;
  const seq = Number.parseInt(match[1], 10);
  return `GNS-${String(seq).padStart(2, "0")}`;
}

export function parseMasterParticipantsCsv(source: RawCsvSource): {
  participants: ParsedMasterParticipant[];
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const participants: ParsedMasterParticipant[] = [];

  const headerMatches =
    source.header.length === EXPECTED_MASTER_HEADER.length &&
    EXPECTED_MASTER_HEADER.every((col, idx) => source.header[idx] === col);

  if (!headerMatches) {
    errors.push(
      `Header Master_Peserta.csv tidak sesuai. Diharapkan: "${EXPECTED_MASTER_HEADER.join(",")}", ditemukan: "${source.header.join(",")}".`,
    );
    return { participants, errors, warnings };
  }

  const seenLegacyIds = new Set<string>();
  const seenPublicIds = new Set<string>();

  source.rows.forEach((cols, index) => {
    const lineNumber = index + 2;
    if (cols.length !== EXPECTED_MASTER_HEADER.length) {
      errors.push(
        `Master L${lineNumber}: jumlah kolom ${cols.length} (seharusnya ${EXPECTED_MASTER_HEADER.length}).`,
      );
      return;
    }

    const [
      rawLegacyId = "",
      rawPublicId = "",
      rawFullName = "",
      rawGroup = "",
      rawVillage = "",
      rawBatch = "",
      rawStatus = "",
    ] = cols;

    const legacyId = rawLegacyId.trim().toUpperCase();
    const participantId = rawPublicId.trim().toUpperCase();
    const fullName = rawFullName.trim();
    const groupTrimmed = rawGroup.trim();
    const group = groupTrimmed.length > 0 ? groupTrimmed : null;
    const village = rawVillage.trim();
    const batch = parseBatchValue(rawBatch);
    const status = parseParticipantStatusValue(rawStatus);
    const rowWarnings: string[] = [];

    if (!LEGACY_ID_PATTERN.test(legacyId)) {
      errors.push(`Master L${lineNumber}: legacy_id "${rawLegacyId}" tidak valid.`);
    } else if (seenLegacyIds.has(legacyId)) {
      errors.push(`Master L${lineNumber}: legacy_id duplikat "${legacyId}".`);
    } else {
      seenLegacyIds.add(legacyId);
    }

    if (!PUBLIC_PARTICIPANT_ID_PATTERN.test(participantId)) {
      errors.push(
        `Master L${lineNumber}: participant_id "${rawPublicId}" tidak sesuai format GNS-01, GNS-10, GNS-100.`,
      );
    } else if (seenPublicIds.has(participantId)) {
      errors.push(`Master L${lineNumber}: participant_id duplikat "${participantId}".`);
    } else {
      seenPublicIds.add(participantId);
    }

    const expectedPublicId = deriveExpectedParticipantId(legacyId);
    if (expectedPublicId && participantId && expectedPublicId !== participantId) {
      errors.push(
        `Master L${lineNumber}: pemetaan ${legacyId} -> ${participantId} tidak konsisten (seharusnya ${expectedPublicId}).`,
      );
    }

    if (!fullName) {
      errors.push(`Master L${lineNumber} (${legacyId}): full_name wajib diisi.`);
    }
    if (!village) {
      errors.push(`Master L${lineNumber} (${legacyId}): village wajib diisi.`);
    }
    if (batch === null) {
      errors.push(`Master L${lineNumber} (${legacyId}): batch "${rawBatch}" tidak valid.`);
    }
    if (status === null) {
      errors.push(
        `Master L${lineNumber} (${legacyId}): status "${rawStatus}" harus Aktif atau Nonaktif.`,
      );
    }

    if (rawFullName !== fullName) {
      rowWarnings.push(`Trailing/leading space pada nama "${rawFullName}" di-trim.`);
    }
    if (rawVillage !== village) {
      rowWarnings.push(`Trailing/leading space pada desa "${rawVillage}" di-trim.`);
    }
    if (fullName.split(/\s+/).length === 1) {
      rowWarnings.push(`Nama "${fullName}" hanya 1 kata (perlu verifikasi nama lengkap).`);
    }

    for (const w of rowWarnings) {
      warnings.push(`Master L${lineNumber} (${legacyId}/${participantId}): ${w}`);
    }

    if (batch !== null && status !== null && fullName && village) {
      participants.push({
        lineNumber,
        legacyId,
        participantId,
        fullName,
        group,
        village,
        batch,
        status,
        warnings: rowWarnings,
      });
    }
  });

  return { participants, errors, warnings };
}

function parseDdMmYyyy(raw: string): { iso: string; year: number } | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw.trim());
  if (!match) return null;
  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return { iso: `${yyyy}-${mm}-${dd}`, year };
}

function parseSourceTimestamp(raw: string): {
  dateIso: string;
  year: number;
  timeStr: string;
  sortKey: string;
} | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{1,2})[.:](\d{2})[.:](\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const [, dd, mm, yyyy, hh, mi, ss] = match;
  const parsedDate = parseDdMmYyyy(`${dd}/${mm}/${yyyy}`);
  if (!parsedDate) return null;
  const hour = Number(hh);
  const minute = Number(mi);
  const second = Number(ss);
  if (hour > 23 || minute > 59 || second > 59) return null;
  const timeStr = `${String(hour).padStart(2, "0")}:${mi}:${ss}`;
  return {
    dateIso: parsedDate.iso,
    year: parsedDate.year,
    timeStr,
    sortKey: `${parsedDate.iso}T${timeStr}`,
  };
}

function normalizeStatusText(raw: string): string {
  return raw
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]|\uFE0F/gu, "")
    .trim()
    .toLowerCase();
}

export function parseAttendanceRealtimeCsv(source: RawCsvSource): {
  scans: ParsedAttendanceScanRow[];
  errors: string[];
} {
  const errors: string[] = [];
  const scans: ParsedAttendanceScanRow[] = [];

  const headerMatches =
    source.header.length === EXPECTED_ATTENDANCE_HEADER.length &&
    EXPECTED_ATTENDANCE_HEADER.every((col, idx) => source.header[idx] === col);

  if (!headerMatches) {
    errors.push(
      `Header Absensi_Realtime.csv tidak sesuai. Diharapkan: "${EXPECTED_ATTENDANCE_HEADER.join(",")}", ditemukan: "${source.header.join(",")}".`,
    );
    return { scans, errors };
  }

  const seenScanIds = new Set<string>();

  source.rows.forEach((cols, index) => {
    const lineNumber = index + 2;
    if (cols.length !== EXPECTED_ATTENDANCE_HEADER.length) {
      errors.push(
        `Attendance L${lineNumber}: jumlah kolom ${cols.length} (seharusnya ${EXPECTED_ATTENDANCE_HEADER.length}).`,
      );
      return;
    }

    const [
      rawScanId = "",
      rawPid = "",
      rawName = "",
      rawVillage = "",
      rawWaktu = "",
      rawStatus = "",
      rawTanggal = "",
      rawTipe = "",
    ] = cols;

    const scanId = rawScanId.trim();
    const legacyParticipantId = rawPid.trim().toUpperCase();

    if (!scanId) {
      errors.push(`Attendance L${lineNumber}: ID_Scan kosong.`);
      return;
    }
    if (seenScanIds.has(scanId)) {
      errors.push(`Attendance L${lineNumber}: ID_Scan duplikat "${scanId}".`);
      return;
    }
    seenScanIds.add(scanId);

    const parsedDate = parseDdMmYyyy(rawTanggal);
    const parsedTs = parseSourceTimestamp(rawWaktu);

    if (!parsedDate) {
      errors.push(`Attendance L${lineNumber} (${scanId}): Tanggal "${rawTanggal}" tidak valid.`);
      return;
    }
    if (!parsedTs) {
      errors.push(`Attendance L${lineNumber} (${scanId}): Waktu_Masuk "${rawWaktu}" tidak valid.`);
      return;
    }

    // Hard rule (DATA_MIGRATION_PLAN.md 9.A.5): year-1900 test rows must NEVER be present.
    if (parsedDate.year === 1900 || parsedTs.year === 1900) {
      errors.push(
        `Attendance L${lineNumber} (${scanId}): ditemukan tanggal percobaan tahun 1900 (${rawTanggal} / ${rawWaktu}). Proses dihentikan.`,
      );
      return;
    }

    if (parsedDate.iso !== parsedTs.dateIso) {
      errors.push(
        `Attendance L${lineNumber} (${scanId}): Tanggal (${rawTanggal}) tidak cocok dengan Waktu_Masuk (${rawWaktu}).`,
      );
      return;
    }

    scans.push({
      lineNumber,
      scanId,
      legacyParticipantId,
      name: rawName.trim(),
      village: rawVillage.trim(),
      dateIso: parsedDate.iso,
      timeStr: parsedTs.timeStr,
      sortKey: parsedTs.sortKey,
      rawStatus: rawStatus.trim(),
      statusNormalized: normalizeStatusText(rawStatus),
      tipeAbsen: rawTipe.trim(),
    });
  });

  return { scans, errors };
}
