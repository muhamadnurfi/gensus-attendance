import { z } from "zod";
import type { AttendanceStatus, ParticipantStatus, SessionStatus } from "@/lib/db/schema";

/**
 * Formats a sequential positive number into GENSUS public Participant ID:
 * 1 -> "GNS-01", 9 -> "GNS-09", 10 -> "GNS-10", 99 -> "GNS-99", 100 -> "GNS-100", 101 -> "GNS-101".
 * Minimum 2 digits with no upper digit cap.
 */
export function formatParticipantId(sequenceNumber: number): string {
  if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1) {
    throw new RangeError("Nomor urut Participant ID harus bilangan bulat positif (>= 1).");
  }
  return `GNS-${String(sequenceNumber).padStart(2, "0")}`;
}

/**
 * Normalizes any GNS-<digits> input (e.g. "gns-1", "GNS-0009", "GNS-0100") to canonical
 * "GNS-01", "GNS-09", "GNS-100" while leaving custom non-numeric operational prefixes intact.
 */
export function normalizeParticipantId(raw: string): string {
  const trimmed = raw.trim();
  const match = /^GNS-0*([1-9]\d*)$/i.exec(trimmed);
  if (match?.[1]) {
    return formatParticipantId(Number.parseInt(match[1], 10));
  }
  return trimmed.toUpperCase();
}

export function formatBatchLabel(batch: number): string {
  return `Batch ${batch}`;
}

const OptionalGroupSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((value) => {
    const trimmed = value?.trim() ?? "";
    return trimmed.length > 0 ? trimmed : null;
  })
  .refine((value) => value === null || value.length <= 80, {
    message: "Nama kelompok maksimal 80 karakter.",
  });

export const CreateParticipantInputSchema = z.object({
  participantId: z
    .string()
    .trim()
    .min(2, "ID Participant minimal 2 karakter.")
    .max(40, "ID Participant maksimal 40 karakter.")
    .optional(),
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  batch: z.coerce
    .number()
    .int("Batch harus berupa angka bulat.")
    .min(1, "Batch minimal 1.")
    .max(999, "Batch maksimal 999.")
    .default(1),
  group: OptionalGroupSchema,
  village: z.string().trim().min(1, "Desa wajib diisi.").max(80, "Nama desa maksimal 80 karakter."),
});

export const UpdateParticipantInputSchema = z.object({
  participantId: z
    .string()
    .trim()
    .min(2, "ID Participant minimal 2 karakter.")
    .max(40, "ID Participant maksimal 40 karakter."),
  fullName: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  batch: z.coerce
    .number()
    .int("Batch harus berupa angka bulat.")
    .min(1, "Batch minimal 1.")
    .max(999, "Batch maksimal 999.")
    .default(1),
  group: OptionalGroupSchema,
  village: z.string().trim().min(1, "Desa wajib diisi.").max(80, "Nama desa maksimal 80 karakter."),
});

export type CreateParticipantInput = z.input<typeof CreateParticipantInputSchema>;
export type UpdateParticipantInput = z.input<typeof UpdateParticipantInputSchema>;

export interface ParticipantRecord {
  id: string;
  participantId: string;
  fullName: string;
  batch: number;
  group: string | null;
  village: string;
  qrToken: string;
  status: ParticipantStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ParticipantListFilters {
  search?: string;
  batch?: number;
  group?: string;
  village?: string;
  status?: ParticipantStatus;
  page?: number;
  pageSize?: number;
}

export interface ParticipantListResult {
  items: ParticipantRecord[];
  total: number;
  page: number;
  pageSize: number;
  filterOptions: {
    batches: number[];
    groups: string[];
    villages: string[];
  };
}

export interface ParticipantHistoryEntry {
  sessionId: string;
  sessionName: string;
  sessionDate: string;
  startTime: string | null;
  endTime: string | null;
  sessionStatus: SessionStatus;
  attendanceStatus: AttendanceStatus;
  stayedUntilEnd: boolean | null;
  recordedAt: string | null;
}

export interface ParticipantDetailSummary {
  totalSessions: number;
  /** Backward-compatible alias equal to `totalSessions` (completed sessions only). */
  completedSessions: number;
  present: number;
  excused: number;
  sick: number;
  absent: number;
  stayedUntilEnd: number;
  leftEarly: number;
  unconfirmed: number;
  attendanceRate: number | null;
}

export interface ParticipantDetailResult {
  participant: ParticipantRecord;
  summary: ParticipantDetailSummary;
  /** Completed sessions enrolled by this participant, newest first. */
  history: ParticipantHistoryEntry[];
}

export interface ParticipantSwitcherOption {
  id: string;
  participantId: string;
  fullName: string;
  batch: number;
  status: ParticipantStatus;
}

export interface ParticipantProfilePageData {
  detail: ParticipantDetailResult;
  switcherOptions: ParticipantSwitcherOption[];
}
