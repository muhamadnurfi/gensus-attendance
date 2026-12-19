import { z } from "zod";
import type { AttendanceStatus, ParticipantStatus, SessionStatus } from "@/lib/db/schema";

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
  group: z
    .string()
    .trim()
    .min(1, "Kelompok wajib diisi.")
    .max(80, "Nama kelompok maksimal 80 karakter."),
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
  group: z
    .string()
    .trim()
    .min(1, "Kelompok wajib diisi.")
    .max(80, "Nama kelompok maksimal 80 karakter."),
  village: z.string().trim().min(1, "Desa wajib diisi.").max(80, "Nama desa maksimal 80 karakter."),
});

export type CreateParticipantInput = z.infer<typeof CreateParticipantInputSchema>;
export type UpdateParticipantInput = z.infer<typeof UpdateParticipantInputSchema>;

export interface ParticipantRecord {
  id: string;
  participantId: string;
  fullName: string;
  group: string;
  village: string;
  qrToken: string;
  status: ParticipantStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ParticipantListFilters {
  search?: string;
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
    groups: string[];
    villages: string[];
  };
}

export interface ParticipantHistoryEntry {
  sessionId: string;
  sessionName: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  sessionStatus: SessionStatus;
  attendanceStatus: AttendanceStatus;
  stayedUntilEnd: boolean | null;
  recordedAt: string;
}

export interface ParticipantDetailResult {
  participant: ParticipantRecord;
  summary: {
    completedSessions: number;
    present: number;
    sick: number;
    excused: number;
    absent: number;
    stayedUntilEnd: number;
    attendanceRate: number | null;
  };
  history: ParticipantHistoryEntry[];
}
