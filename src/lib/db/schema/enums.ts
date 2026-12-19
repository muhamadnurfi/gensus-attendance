import { pgEnum } from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["admin", "panitia"]);

export const accountStatusEnum = pgEnum("account_status", ["active", "inactive"]);

export const participantStatusEnum = pgEnum("participant_status", ["active", "inactive"]);

export const sessionStatusEnum = pgEnum("session_status", [
  "scheduled",
  "ongoing",
  "completed",
  "cancelled",
]);

export const attendanceStatusEnum = pgEnum("attendance_status", [
  "present",
  "sick",
  "excused",
  "absent",
]);

export const auditActionEnum = pgEnum("audit_action", [
  // Participant
  "PARTICIPANT_CREATE",
  "PARTICIPANT_UPDATE",
  "PARTICIPANT_DEACTIVATE",
  "PARTICIPANT_ACTIVATE",
  "PARTICIPANT_DELETE",
  "PARTICIPANT_QR_REGENERATE",
  // Committee
  "COMMITTEE_CREATE",
  "COMMITTEE_UPDATE",
  "COMMITTEE_ACTIVATE",
  "COMMITTEE_DEACTIVATE",
  // Session
  "SESSION_CREATE",
  "SESSION_UPDATE",
  "SESSION_STATUS",
  "SESSION_CANCEL",
  "SESSION_DELETE",
  // Attendance
  "ATTENDANCE_CREATE",
  "ATTENDANCE_STATUS",
  "ATTENDANCE_UPDATE",
  "ATTENDANCE_STAYED",
  // Authentication
  "LOGIN_SUCCESS",
  "LOGIN_FAILED",
  "LOGOUT",
]);

export const auditTargetTypeEnum = pgEnum("audit_target_type", [
  "participant",
  "committee",
  "session",
  "attendance",
  "auth",
]);

export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type AccountStatus = (typeof accountStatusEnum.enumValues)[number];
export type ParticipantStatus = (typeof participantStatusEnum.enumValues)[number];
export type SessionStatus = (typeof sessionStatusEnum.enumValues)[number];
export type AttendanceStatus = (typeof attendanceStatusEnum.enumValues)[number];
export type AuditAction = (typeof auditActionEnum.enumValues)[number];
export type AuditTargetType = (typeof auditTargetTypeEnum.enumValues)[number];
