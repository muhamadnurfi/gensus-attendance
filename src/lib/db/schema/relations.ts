import { relations } from "drizzle-orm";
import { authAccounts, authSessions, authUsers } from "./auth";
import {
  attendance,
  auditLogs,
  migrationRecords,
  migrationRuns,
  participants,
  sessionParticipants,
  sessions,
} from "./domain";

export const authUsersRelations = relations(authUsers, ({ many }) => ({
  authSessions: many(authSessions),
  authAccounts: many(authAccounts),
  createdSessions: many(sessions),
  recordedAttendance: many(attendance),
  auditLogs: many(auditLogs),
}));

export const authSessionsRelations = relations(authSessions, ({ one }) => ({
  user: one(authUsers, {
    fields: [authSessions.userId],
    references: [authUsers.id],
  }),
}));

export const authAccountsRelations = relations(authAccounts, ({ one }) => ({
  user: one(authUsers, {
    fields: [authAccounts.userId],
    references: [authUsers.id],
  }),
}));

export const participantsRelations = relations(participants, ({ many }) => ({
  sessionParticipants: many(sessionParticipants),
  attendanceRecords: many(attendance),
}));

export const sessionsRelations = relations(sessions, ({ one, many }) => ({
  creator: one(authUsers, {
    fields: [sessions.createdBy],
    references: [authUsers.id],
  }),
  sessionParticipants: many(sessionParticipants),
  attendanceRecords: many(attendance),
}));

export const sessionParticipantsRelations = relations(sessionParticipants, ({ one }) => ({
  session: one(sessions, {
    fields: [sessionParticipants.sessionId],
    references: [sessions.id],
  }),
  participant: one(participants, {
    fields: [sessionParticipants.participantId],
    references: [participants.id],
  }),
}));

export const attendanceRelations = relations(attendance, ({ one }) => ({
  session: one(sessions, {
    fields: [attendance.sessionId],
    references: [sessions.id],
  }),
  participant: one(participants, {
    fields: [attendance.participantId],
    references: [participants.id],
  }),
  recorder: one(authUsers, {
    fields: [attendance.recordedBy],
    references: [authUsers.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  actor: one(authUsers, {
    fields: [auditLogs.actorId],
    references: [authUsers.id],
  }),
}));

export const migrationRunsRelations = relations(migrationRuns, ({ many }) => ({
  records: many(migrationRecords),
}));

export const migrationRecordsRelations = relations(migrationRecords, ({ one }) => ({
  run: one(migrationRuns, {
    fields: [migrationRecords.runId],
    references: [migrationRuns.id],
  }),
}));
