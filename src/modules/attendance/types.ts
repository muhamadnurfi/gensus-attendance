import { z } from "zod";
import type { AttendanceStatus, SessionStatus } from "@/lib/db/schema";

export const RecordQrAttendanceInputSchema = z.object({
  sessionId: z.string().uuid("ID Session tidak valid."),
  qrToken: z.string().trim().min(1, "QR Code tidak boleh kosong."),
});

export const UpdateAttendanceStatusInputSchema = z.object({
  sessionId: z.string().uuid("ID Session tidak valid."),
  participantUuid: z.string().uuid("ID Participant tidak valid."),
  attendanceStatus: z.enum(["present", "sick", "excused", "absent"]),
});

export const UpdateStayedUntilEndInputSchema = z.object({
  sessionId: z.string().uuid("ID Session tidak valid."),
  participantUuid: z.string().uuid("ID Participant tidak valid."),
  stayedUntilEnd: z.boolean().nullable(),
});

export type RecordQrAttendanceInput = z.infer<typeof RecordQrAttendanceInputSchema>;
export type UpdateAttendanceStatusInput = z.infer<typeof UpdateAttendanceStatusInputSchema>;
export type UpdateStayedUntilEndInput = z.infer<typeof UpdateStayedUntilEndInputSchema>;

export interface AttendanceMutationResult {
  attendanceId: string;
  sessionId: string;
  participantUuid: string;
  participantId: string;
  fullName: string;
  group: string | null;
  village: string;
  attendanceStatus: AttendanceStatus;
  stayedUntilEnd: boolean | null;
  recordedAt: string;
}

export interface ClosingRollCallParticipant {
  attendanceId: string;
  participantUuid: string;
  participantId: string;
  fullName: string;
  group: string | null;
  village: string;
  stayedUntilEnd: boolean | null;
  recordedAt: string;
}

export interface ClosingRollCallResult {
  sessionId: string;
  sessionName: string;
  sessionStatus: SessionStatus;
  totalPresent: number;
  confirmedTrue: number;
  confirmedFalse: number;
  unconfirmedCount: number;
  isComplete: boolean;
  participants: ClosingRollCallParticipant[];
}
