import { z } from "zod";
import type { AttendanceStatus, ParticipantStatus, SessionStatus } from "@/lib/db/schema";

// Valid 24-hour clock times: 00:00 through 23:59, plus 24:00 (supported natively by PostgreSQL `time`).
const TIME_24H_PATTERN = /^(?:(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?|24:00(?::00)?)$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const CreateSessionInputSchema = z
  .object({
    sessionName: z
      .string()
      .trim()
      .min(2, "Nama Session minimal 2 karakter.")
      .max(150, "Nama Session maksimal 150 karakter."),
    sessionDate: z.string().regex(DATE_PATTERN, "Format tanggal harus YYYY-MM-DD."),
    startTime: z
      .string()
      .regex(TIME_24H_PATTERN, "Format waktu mulai harus 24 jam (00:00 sampai 24:00)."),
    endTime: z
      .string()
      .regex(TIME_24H_PATTERN, "Format waktu selesai harus 24 jam (00:00 sampai 24:00)."),
  })
  .refine((data) => normalizeTime(data.endTime) > normalizeTime(data.startTime), {
    message: "Waktu selesai harus lebih akhir daripada waktu mulai.",
    path: ["endTime"],
  });

export const UpdateSessionInputSchema = CreateSessionInputSchema;

export function normalizeTime(value: string): string {
  return value.length === 5 ? `${value}:00` : value;
}

export type CreateSessionInput = z.infer<typeof CreateSessionInputSchema>;
export type UpdateSessionInput = z.infer<typeof UpdateSessionInputSchema>;

export interface SessionSummaryCounts {
  totalParticipants: number;
  present: number;
  sick: number;
  excused: number;
  absent: number;
  stayedTrue: number;
  stayedFalse: number;
  stayedUnconfirmed: number;
  attendanceRate: number | null;
}

export interface SessionListItem {
  id: string;
  sessionName: string;
  sessionDate: string;
  startTime: string | null;
  endTime: string | null;
  status: SessionStatus;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
  counts: SessionSummaryCounts;
}

export interface SessionListFilters {
  search?: string;
  status?: SessionStatus;
  dateFrom?: string;
  dateTo?: string;
  sort?: "newest" | "oldest";
  page?: number;
  pageSize?: number;
}

export interface SessionListResult {
  items: SessionListItem[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SessionDetailParticipantRow {
  attendanceId: string | null;
  participantUuid: string;
  participantId: string;
  fullName: string;
  group: string | null;
  village: string;
  participantStatus: ParticipantStatus;
  attendanceStatus: AttendanceStatus;
  stayedUntilEnd: boolean | null;
  recordedAt: string | null;
}

export interface SessionDetailFilters {
  search?: string;
  attendanceStatus?: AttendanceStatus;
}

export interface SessionDetailResult {
  session: SessionListItem;
  participants: SessionDetailParticipantRow[];
}
