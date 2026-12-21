import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { authUsers } from "./auth";
import {
  attendanceStatusEnum,
  auditActionEnum,
  auditTargetTypeEnum,
  participantStatusEnum,
  sessionStatusEnum,
} from "./enums";

/**
 * PRD 17.2 — Participants (peserta pengajian; tidak memiliki akun login).
 */
export const participants = pgTable(
  "participants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    participantId: text("participant_id").notNull().unique(),
    fullName: text("full_name").notNull(),
    batch: integer("batch").notNull().default(1),
    group: text("group_name"),
    village: text("village").notNull(),
    qrToken: text("qr_token").notNull().unique(),
    status: participantStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("chk_participants_batch_positive", sql`${table.batch} >= 1`),
    index("idx_participants_full_name").on(table.fullName),
    index("idx_participants_batch").on(table.batch),
    index("idx_participants_group").on(table.group),
    index("idx_participants_village").on(table.village),
    index("idx_participants_status").on(table.status),
  ],
);

/**
 * PRD 17.3 — Sessions (kegiatan pengajian GENSUS).
 */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionName: text("session_name").notNull(),
    sessionDate: date("session_date").notNull(),
    startTime: time("start_time"),
    endTime: time("end_time"),
    status: sessionStatusEnum("status").notNull().default("scheduled"),
    createdBy: text("created_by")
      .notNull()
      .references(() => authUsers.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "chk_sessions_time_order",
      sql`(${table.startTime} IS NULL AND ${table.endTime} IS NULL) OR (${table.startTime} IS NOT NULL AND ${table.endTime} IS NOT NULL AND ${table.endTime} > ${table.startTime})`,
    ),
    index("idx_sessions_date").on(table.sessionDate),
    index("idx_sessions_status").on(table.status),
    index("idx_sessions_date_status").on(table.sessionDate, table.status),
  ],
);

/**
 * PRD 17.4 — SessionParticipants (daftar Participant terdaftar pada tiap Session).
 * `onDelete: "restrict"` on participantId prevents hard-deleting historical participants.
 */
export const sessionParticipants = pgTable(
  "session_participants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_session_participants_session_participant").on(
      table.sessionId,
      table.participantId,
    ),
    index("idx_session_participants_session_id").on(table.sessionId),
    index("idx_session_participants_participant_id").on(table.participantId),
  ],
);

/**
 * PRD 17.5 — Attendance (status kehadiran & Stayed Until the End per Participant per Session).
 * CHECK constraint guarantees `stayed_until_end` is only non-null when `attendance_status = 'present'`.
 */
export const attendance = pgTable(
  "attendance",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => participants.id, { onDelete: "restrict" }),
    attendanceStatus: attendanceStatusEnum("attendance_status").notNull().default("absent"),
    stayedUntilEnd: boolean("stayed_until_end"),
    recordedBy: text("recorded_by").references(() => authUsers.id, { onDelete: "restrict" }),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_attendance_session_participant").on(table.sessionId, table.participantId),
    check(
      "chk_attendance_stayed_only_when_present",
      sql`${table.stayedUntilEnd} IS NULL OR ${table.attendanceStatus} = 'present'`,
    ),
    index("idx_attendance_session_id").on(table.sessionId),
    index("idx_attendance_participant_id").on(table.participantId),
    index("idx_attendance_status").on(table.attendanceStatus),
  ],
);

/**
 * PRD 17.6 — AuditLogs (append-only server-side audit trail).
 */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    timestamp: timestamp("timestamp", { withTimezone: true }).notNull().defaultNow(),
    actorId: text("actor_id").references(() => authUsers.id, { onDelete: "set null" }),
    actorName: text("actor_name").notNull(),
    actorRole: text("actor_role").notNull(),
    action: auditActionEnum("action").notNull(),
    targetType: auditTargetTypeEnum("target_type").notNull(),
    targetId: text("target_id"),
    summary: text("summary").notNull(),
    beforeValue: jsonb("before_value").$type<Record<string, unknown> | null>(),
    afterValue: jsonb("after_value").$type<Record<string, unknown> | null>(),
  },
  (table) => [
    index("idx_audit_logs_timestamp").on(table.timestamp),
    index("idx_audit_logs_action").on(table.action),
    index("idx_audit_logs_actor_role").on(table.actorRole),
    index("idx_audit_logs_target").on(table.targetType, table.targetId),
  ],
);

/**
 * Data Migration Tracking — audit trail for historical import runs (validate / import / cleanup).
 */
export const migrationRuns = pgTable(
  "migration_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    batchKey: text("batch_key").notNull(),
    targetEnv: text("target_env").notNull(),
    mode: text("mode").notNull(),
    status: text("status").notNull(),
    sourceFiles: jsonb("source_files")
      .$type<Array<{ path: string; sha256: string; rows: number }>>()
      .notNull(),
    summary: jsonb("summary").$type<Record<string, unknown>>().notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_migration_runs_batch_key").on(table.batchKey),
    index("idx_migration_runs_started_at").on(table.startedAt),
  ],
);

/**
 * Data Migration Idempotency & Lineage — 1-to-1 sourceKey tracking per entityType.
 */
export const migrationRecords = pgTable(
  "migration_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => migrationRuns.id, { onDelete: "cascade" }),
    entityType: text("entity_type").notNull(),
    sourceKey: text("source_key").notNull(),
    targetId: uuid("target_id"),
    outcome: text("outcome").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_migration_records_entity_source").on(table.entityType, table.sourceKey),
    index("idx_migration_records_run_id").on(table.runId),
    index("idx_migration_records_target_id").on(table.targetId),
  ],
);

export type ParticipantRow = typeof participants.$inferSelect;
export type NewParticipantRow = typeof participants.$inferInsert;
export type SessionRow = typeof sessions.$inferSelect;
export type NewSessionRow = typeof sessions.$inferInsert;
export type SessionParticipantRow = typeof sessionParticipants.$inferSelect;
export type AttendanceRow = typeof attendance.$inferSelect;
export type AuditLogRow = typeof auditLogs.$inferSelect;
export type MigrationRunRow = typeof migrationRuns.$inferSelect;
export type MigrationRecordRow = typeof migrationRecords.$inferSelect;
