import { and, count, eq } from "drizzle-orm";
import type { Database } from "@/lib/db";
import {
  attendance,
  auditLogs,
  authUsers,
  migrationRecords,
  migrationRuns,
  participants,
  sessionParticipants,
  sessions,
} from "@/lib/db/schema";
import { assertNotProduction, type RuntimeEnv } from "@/lib/env";
import { recordAuditLog } from "@/modules/audit/server";
import type { MigrationValidationPlan } from "./transformer";

export interface DevCleanupPreview {
  willDelete: {
    attendance: number;
    sessionParticipants: number;
    sessions: number;
    participants: number;
    migrationRecords: number;
    migrationRuns: number;
  };
  willPreserve: {
    authUsers: number;
    auditLogs: number;
  };
  sampleParticipants: Array<{ participantId: string; fullName: string }>;
  sampleSessions: Array<{ sessionDate: string; sessionName: string; status: string }>;
}

export interface DevCleanupResult {
  mode: "dry-run" | "applied";
  preview: DevCleanupPreview;
}

export interface MigrationExecutionResult {
  mode: "validate" | "import";
  runId: string | null;
  batchKey: string;
  targetEnv: string;
  inserted: {
    participants: number;
    sessions: number;
    sessionParticipants: number;
    attendance: number;
    scanSourceRecords: number;
    ignoredScanRecords: number;
  };
  skipped: {
    participants: number;
    sessions: number;
    sessionParticipants: number;
    attendance: number;
    scanSourceRecords: number;
  };
  summary: MigrationValidationPlan["summary"];
}

function generateFreshQrToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `gns_${hex}`;
}

/**
 * Inspects dummy domain data in DEV without mutating anything.
 */
export async function previewDevDomainCleanup(db: Database): Promise<DevCleanupPreview> {
  const [
    [attRow],
    [spRow],
    [sessRow],
    [partRow],
    [migRecRow],
    [migRunRow],
    [usersRow],
    [auditRow],
    sampleParticipants,
    sampleSessions,
  ] = await Promise.all([
    db.select({ value: count() }).from(attendance),
    db.select({ value: count() }).from(sessionParticipants),
    db.select({ value: count() }).from(sessions),
    db.select({ value: count() }).from(participants),
    db.select({ value: count() }).from(migrationRecords),
    db.select({ value: count() }).from(migrationRuns),
    db.select({ value: count() }).from(authUsers),
    db.select({ value: count() }).from(auditLogs),
    db
      .select({ participantId: participants.participantId, fullName: participants.fullName })
      .from(participants)
      .limit(20),
    db
      .select({
        sessionDate: sessions.sessionDate,
        sessionName: sessions.sessionName,
        status: sessions.status,
      })
      .from(sessions)
      .limit(20),
  ]);

  return {
    willDelete: {
      attendance: attRow?.value ?? 0,
      sessionParticipants: spRow?.value ?? 0,
      sessions: sessRow?.value ?? 0,
      participants: partRow?.value ?? 0,
      migrationRecords: migRecRow?.value ?? 0,
      migrationRuns: migRunRow?.value ?? 0,
    },
    willPreserve: {
      authUsers: usersRow?.value ?? 0,
      auditLogs: auditRow?.value ?? 0,
    },
    sampleParticipants,
    sampleSessions,
  };
}

/**
 * Cleans up dummy domain tables in `gensus-dev` using FK-safe order while preserving
 * all authentication accounts (`auth_users`, `auth_accounts`, `auth_sessions`, `auth_verifications`)
 * and append-only `audit_logs`.
 *
 * Hard-blocked on production via `assertNotProduction(env)`. Default mode is dry-run (`apply: false`).
 */
export async function cleanupDevDomainData(
  db: Database,
  env: Pick<RuntimeEnv, "appEnv" | "databaseUrl">,
  options: { apply?: boolean } = {},
): Promise<DevCleanupResult> {
  // Hard safety guard: NEVER allow cleanup on production.
  assertNotProduction(env);

  const preview = await previewDevDomainCleanup(db);
  if (!options.apply) {
    return { mode: "dry-run", preview };
  }

  await db.transaction(async (tx) => {
    // FK-safe deletion order (attendance & session_participants use ON DELETE RESTRICT to participants).
    await tx.delete(attendance);
    await tx.delete(sessionParticipants);
    await tx.delete(sessions);
    await tx.delete(participants);
    await tx.delete(migrationRecords);
    await tx.delete(migrationRuns);

    await recordAuditLog(tx, {
      actorId: null,
      actorName: "System Migration Cleanup",
      actorRole: "system",
      action: "SESSION_DELETE",
      targetType: "session",
      targetId: null,
      summary: `Pembersihan data domain dummy DEV sebelum migrasi historis (${preview.willDelete.participants} peserta, ${preview.willDelete.sessions} sesi, ${preview.willDelete.attendance} attendance; akun auth dipertahankan).`,
      beforeValue: preview.willDelete,
      afterValue: {
        participants: 0,
        sessions: 0,
        sessionParticipants: 0,
        attendance: 0,
        preservedAuthUsers: preview.willPreserve.authUsers,
      },
    });
  });

  return { mode: "applied", preview };
}

/**
 * Validates (default) or idempotently imports the historical migration plan inside an atomic transaction.
 *
 * - Default mode is `"validate"` (0 DB writes).
 * - `"import"` blocks if ANY `blockingErrors` exist and refuses production unless `allowProduction === true`.
 * - Re-running `"import"` with the same source files inserts 0 duplicates and preserves existing QR tokens.
 */
export async function executeHistoricalMigration(
  db: Database,
  env: Pick<RuntimeEnv, "appEnv" | "databaseUrl">,
  plan: MigrationValidationPlan,
  options: {
    mode?: "validate" | "import";
    allowProduction?: boolean;
    batchKey?: string;
    actorId?: string;
  } = {},
): Promise<MigrationExecutionResult> {
  const mode = options.mode ?? "validate";
  const batchKey = options.batchKey ?? "gensus-historical-2026-batch1";

  if (!options.allowProduction) {
    assertNotProduction(env);
  }

  const inserted = {
    participants: 0,
    sessions: 0,
    sessionParticipants: 0,
    attendance: 0,
    scanSourceRecords: 0,
    ignoredScanRecords: 0,
  };
  const skipped = {
    participants: 0,
    sessions: 0,
    sessionParticipants: 0,
    attendance: 0,
    scanSourceRecords: 0,
  };

  if (mode === "validate") {
    return {
      mode: "validate",
      runId: null,
      batchKey,
      targetEnv: env.appEnv,
      inserted,
      skipped,
      summary: plan.summary,
    };
  }

  if (plan.blockingErrors.length > 0) {
    throw new Error(
      `Import dibatalkan karena masih terdapat ${plan.blockingErrors.length} blocking error:\n- ${plan.blockingErrors.join("\n- ")}`,
    );
  }

  return db.transaction(async (tx) => {
    // Resolve an active Admin account to attribute historical sessions/attendance (never mutates auth_users).
    let adminId = options.actorId;
    if (!adminId) {
      const [activeAdmin] = await tx
        .select({ id: authUsers.id })
        .from(authUsers)
        .where(and(eq(authUsers.role, "admin"), eq(authUsers.accountStatus, "active")))
        .limit(1);
      if (!activeAdmin) {
        throw new Error(
          "Tidak ditemukan akun Admin aktif di auth_users untuk atributsi pembuat sesi historis.",
        );
      }
      adminId = activeAdmin.id;
    }

    const [runRow] = await tx
      .insert(migrationRuns)
      .values({
        batchKey,
        targetEnv: env.appEnv,
        mode: "import",
        status: "running",
        sourceFiles: plan.sourceFiles,
        summary: plan.summary,
      })
      .returning({ id: migrationRuns.id });

    if (!runRow) {
      throw new Error("Gagal membuat record migration_runs.");
    }

    // Load existing migration_records for fast idempotency checks
    const existingMigRecords = await tx
      .select({
        entityType: migrationRecords.entityType,
        sourceKey: migrationRecords.sourceKey,
        targetId: migrationRecords.targetId,
      })
      .from(migrationRecords);

    const migLookup = new Map<string, string | null>(
      existingMigRecords.map((r) => [`${r.entityType}:${r.sourceKey}`, r.targetId]),
    );

    // 1. Participants (34 master rows -> deterministic GNS-01..GNS-34 with fresh backend QR tokens)
    const legacyToUuid = new Map<string, string>();
    const existingParticipants = await tx
      .select({ id: participants.id, participantId: participants.participantId })
      .from(participants);
    const existingByPublicId = new Map(existingParticipants.map((p) => [p.participantId, p.id]));

    for (const p of plan.participants) {
      const migKey = `participant:${p.legacyId}`;
      const existingMappedId = migLookup.get(migKey);
      if (existingMappedId) {
        legacyToUuid.set(p.legacyId, existingMappedId);
        skipped.participants += 1;
        continue;
      }

      const collisionUuid = existingByPublicId.get(p.participantId);
      if (collisionUuid) {
        throw new Error(
          `Benturan participant_id "${p.participantId}" di database (UUID=${collisionUuid}) yang belum berasal dari migrasi. Jalankan cleanup DEV terlebih dahulu sebelum import.`,
        );
      }

      const [created] = await tx
        .insert(participants)
        .values({
          participantId: p.participantId,
          fullName: p.fullName,
          batch: p.batch,
          group: p.group,
          village: p.village,
          qrToken: generateFreshQrToken(),
          status: p.status,
        })
        .returning({ id: participants.id });

      if (!created) {
        throw new Error(`Gagal menyisipkan peserta ${p.participantId}.`);
      }

      legacyToUuid.set(p.legacyId, created.id);
      await tx.insert(migrationRecords).values({
        runId: runRow.id,
        entityType: "participant",
        sourceKey: p.legacyId,
        targetId: created.id,
        outcome: "inserted",
        note: `${p.legacyId} -> ${p.participantId} (Batch ${p.batch})`,
      });
      migLookup.set(migKey, created.id);
      inserted.participants += 1;
    }

    // 2. Historical Sessions (16 merged sessions with NULL startTime/endTime, status = completed)
    const sessionKeyToUuid = new Map<string, string>();
    for (const s of plan.sessions) {
      const migKey = `session:${s.sourceKey}`;
      const existingSessionId = migLookup.get(migKey);
      if (existingSessionId) {
        sessionKeyToUuid.set(s.sourceKey, existingSessionId);
        skipped.sessions += 1;
        continue;
      }

      const [created] = await tx
        .insert(sessions)
        .values({
          sessionName: s.sessionName,
          sessionDate: s.sessionDate,
          startTime: null,
          endTime: null,
          status: s.status,
          createdBy: adminId,
        })
        .returning({ id: sessions.id });

      if (!created) {
        throw new Error(`Gagal menyisipkan sesi historis ${s.sessionDate}.`);
      }

      sessionKeyToUuid.set(s.sourceKey, created.id);
      await tx.insert(migrationRecords).values({
        runId: runRow.id,
        entityType: "session",
        sourceKey: s.sourceKey,
        targetId: created.id,
        outcome: "inserted",
        note: s.isOvernight ? `Overnight merge: ${s.sourceDates.join(" + ")}` : s.sessionDate,
      });
      migLookup.set(migKey, created.id);
      inserted.sessions += 1;
    }

    // 2b. Active Master Session Roster (enroll every active master participant in all historical sessions;
    //     enrolled participants without an attendance row render/aggregate as default "absent" via LEFT JOIN,
    //     without fabricating fake attendance or scan records. Inactive participants are NOT auto-enrolled.)
    const existingSpRows = await tx
      .select({
        sessionId: sessionParticipants.sessionId,
        participantId: sessionParticipants.participantId,
      })
      .from(sessionParticipants);
    const existingSpSet = new Set(existingSpRows.map((r) => `${r.sessionId}:${r.participantId}`));

    const activeMasterParticipants = plan.participants.filter((p) => p.status === "active");
    const missingRosterPairs: Array<{
      sessionId: string;
      participantId: string;
      sourceKey: string;
    }> = [];

    for (const s of plan.sessions) {
      const sessionUuid = sessionKeyToUuid.get(s.sourceKey);
      if (!sessionUuid) continue;

      for (const p of activeMasterParticipants) {
        const participantUuid = legacyToUuid.get(p.legacyId);
        if (!participantUuid) continue;

        const pairKey = `${sessionUuid}:${participantUuid}`;
        if (existingSpSet.has(pairKey)) {
          skipped.sessionParticipants += 1;
          continue;
        }
        existingSpSet.add(pairKey);
        missingRosterPairs.push({
          sessionId: sessionUuid,
          participantId: participantUuid,
          sourceKey: `${p.legacyId}|${s.sourceKey}`,
        });
      }
    }

    if (missingRosterPairs.length > 0) {
      const spBatchInserted = await tx
        .insert(sessionParticipants)
        .values(
          missingRosterPairs.map((m) => ({
            sessionId: m.sessionId,
            participantId: m.participantId,
          })),
        )
        .onConflictDoNothing()
        .returning({
          id: sessionParticipants.id,
          sessionId: sessionParticipants.sessionId,
          participantId: sessionParticipants.participantId,
        });

      const spIdByPair = new Map(
        spBatchInserted.map((r) => [`${r.sessionId}:${r.participantId}`, r.id]),
      );

      const spMigRecordsToInsert = missingRosterPairs
        .map((m) => {
          const targetId = spIdByPair.get(`${m.sessionId}:${m.participantId}`);
          if (!targetId) return null;
          return {
            runId: runRow.id,
            entityType: "session_participant" as const,
            sourceKey: m.sourceKey,
            targetId,
            outcome: "inserted" as const,
            note: "Active master roster enrollment (default Absent if no attendance record)",
          };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);

      if (spMigRecordsToInsert.length > 0) {
        await tx.insert(migrationRecords).values(spMigRecordsToInsert).onConflictDoNothing();
      }
      inserted.sessionParticipants += spBatchInserted.length;
    }

    // 3. Validated Attendance Records (ONLY verified CSV records; never fabricate fake attendance rows.
    //    If an inactive master participant had a verified historical record, enroll them for that session only.)
    for (const rec of plan.attendanceRecords) {
      const migKey = `attendance:${rec.sourceKey}`;
      const existingAttId = migLookup.get(migKey);
      const participantUuid = legacyToUuid.get(rec.legacyParticipantId);
      const sessionUuid = sessionKeyToUuid.get(rec.sessionSourceKey);

      if (!participantUuid || !sessionUuid) {
        throw new Error(
          `Relasi tidak ditemukan untuk attendance ${rec.sourceKey} (participant=${participantUuid}, session=${sessionUuid}).`,
        );
      }

      let attendanceUuid = existingAttId ?? null;

      if (existingAttId) {
        skipped.attendance += 1;
      } else {
        const pairKey = `${sessionUuid}:${participantUuid}`;
        if (!existingSpSet.has(pairKey)) {
          const spInserted = await tx
            .insert(sessionParticipants)
            .values({
              sessionId: sessionUuid,
              participantId: participantUuid,
            })
            .onConflictDoNothing()
            .returning({ id: sessionParticipants.id });
          existingSpSet.add(pairKey);
          if (spInserted.length > 0) {
            inserted.sessionParticipants += 1;
          }
        }

        const [createdAtt] = await tx
          .insert(attendance)
          .values({
            sessionId: sessionUuid,
            participantId: participantUuid,
            attendanceStatus: rec.attendanceStatus,
            stayedUntilEnd: rec.stayedUntilEnd,
            recordedBy: adminId,
            recordedAt: new Date(rec.recordedAtIso),
          })
          .returning({ id: attendance.id });

        if (!createdAtt) {
          throw new Error(`Gagal menyisipkan attendance ${rec.sourceKey}.`);
        }
        attendanceUuid = createdAtt.id;

        await tx.insert(migrationRecords).values({
          runId: runRow.id,
          entityType: "attendance",
          sourceKey: rec.sourceKey,
          targetId: createdAtt.id,
          outcome: "inserted",
          note: `${rec.attendanceStatus}/${String(rec.stayedUntilEnd)} (scans: ${rec.sourceScanIds.join(",")})`,
        });
        migLookup.set(migKey, createdAtt.id);
        inserted.attendance += 1;
      }

      // Trace every source ID_Scan used for this attendance record
      for (const scanId of rec.sourceScanIds) {
        const scanKey = `scan_source:${scanId}`;
        if (migLookup.has(scanKey)) {
          skipped.scanSourceRecords += 1;
          continue;
        }
        await tx.insert(migrationRecords).values({
          runId: runRow.id,
          entityType: "scan_source",
          sourceKey: scanId,
          targetId: attendanceUuid,
          outcome: "inserted",
          note: `Mapped to ${rec.sourceKey}`,
        });
        migLookup.set(scanKey, attendanceUuid);
        inserted.scanSourceRecords += 1;
      }
    }

    // 4. Trace ignored misclick source scans (L697 & L314) without altering source CSV
    for (const ignored of plan.ignoredScans) {
      const scanKey = `scan_source:${ignored.scanId}`;
      if (migLookup.has(scanKey)) {
        skipped.scanSourceRecords += 1;
        continue;
      }
      await tx.insert(migrationRecords).values({
        runId: runRow.id,
        entityType: "scan_source",
        sourceKey: ignored.scanId,
        targetId: null,
        outcome: "ignored_exception",
        note: ignored.reason,
      });
      migLookup.set(scanKey, null);
      inserted.ignoredScanRecords += 1;
    }

    const runSummary = {
      ...plan.summary,
      inserted,
      skipped,
    };

    await tx
      .update(migrationRuns)
      .set({
        status: "completed",
        summary: runSummary,
        finishedAt: new Date(),
      })
      .where(eq(migrationRuns.id, runRow.id));

    await recordAuditLog(tx, {
      actorId: adminId,
      actorName: "System Historical Migration",
      actorRole: "system",
      action: "ATTENDANCE_CREATE",
      targetType: "attendance",
      targetId: runRow.id,
      summary: `Migrasi historis "${batchKey}" selesai (${inserted.participants} peserta, ${inserted.sessions} sesi, ${inserted.sessionParticipants} roster sesi, ${inserted.attendance} attendance baru; ${skipped.participants}/${skipped.sessions}/${skipped.sessionParticipants}/${skipped.attendance} dilewati).`,
      afterValue: runSummary,
    });

    return {
      mode: "import",
      runId: runRow.id,
      batchKey,
      targetEnv: env.appEnv,
      inserted,
      skipped,
      summary: plan.summary,
    };
  });
}
