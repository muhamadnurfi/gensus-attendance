import { and, asc, count, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import type { Database } from "@/lib/db";
import {
  attendance,
  type ParticipantRow,
  type ParticipantStatus,
  participants,
  sessionParticipants,
  sessions,
} from "@/lib/db/schema";
import { DuplicateRecordError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditLog } from "@/modules/audit/server";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import { summarizeAttendanceRows } from "@/modules/reports/metrics";
import {
  type CreateParticipantInput,
  CreateParticipantInputSchema,
  formatParticipantId,
  normalizeParticipantId,
  type ParticipantDetailResult,
  type ParticipantListFilters,
  type ParticipantListResult,
  type ParticipantRecord,
  type ParticipantSwitcherOption,
  type UpdateParticipantInput,
  UpdateParticipantInputSchema,
} from "../types";

function mapParticipant(row: ParticipantRow): ParticipantRecord {
  return {
    id: row.id,
    participantId: row.participantId,
    fullName: row.fullName,
    batch: row.batch,
    group: row.group,
    village: row.village,
    qrToken: row.qrToken,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function generateQrToken(): string {
  return `gns_${crypto.randomUUID().replaceAll("-", "")}`;
}

async function generateNextParticipantId(db: Database): Promise<string> {
  const rows = await db.select({ participantId: participants.participantId }).from(participants);
  let maxNumber = 0;
  for (const row of rows) {
    const match = /^GNS-0*([1-9]\d*)$/i.exec(row.participantId);
    if (match?.[1]) {
      const num = Number.parseInt(match[1], 10);
      if (num > maxNumber) {
        maxNumber = num;
      }
    }
  }
  return formatParticipantId(maxNumber + 1);
}

const NUMERIC_PARTICIPANT_ID_SORT = sql`CASE WHEN ${participants.participantId} ~ '^GNS-[0-9]+$' THEN CAST(SUBSTRING(${participants.participantId} FROM '^GNS-([0-9]+)$') AS INTEGER) ELSE 2147483647 END`;

export async function listParticipantsRepo(
  db: Database,
  filters: ParticipantListFilters = {},
): Promise<ParticipantListResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  const conditions = [];

  if (filters.batch !== undefined) {
    conditions.push(eq(participants.batch, filters.batch));
  }
  if (filters.group) {
    conditions.push(eq(participants.group, filters.group));
  }
  if (filters.village) {
    conditions.push(eq(participants.village, filters.village));
  }
  if (filters.status) {
    conditions.push(eq(participants.status, filters.status));
  }

  const trimmedSearch = filters.search?.trim();
  if (trimmedSearch) {
    const pattern = `%${trimmedSearch}%`;
    conditions.push(
      or(ilike(participants.participantId, pattern), ilike(participants.fullName, pattern)),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [totalRows, rows, filterFacetRows] = await Promise.all([
    db.select({ value: count() }).from(participants).where(whereClause),
    db
      .select()
      .from(participants)
      .where(whereClause)
      .orderBy(
        asc(NUMERIC_PARTICIPANT_ID_SORT),
        asc(participants.participantId),
        asc(participants.fullName),
      )
      .limit(pageSize)
      .offset(offset),
    db
      .selectDistinct({
        batch: participants.batch,
        group: participants.group,
        village: participants.village,
      })
      .from(participants),
  ]);
  const [totalRow] = totalRows;

  const batches = Array.from(new Set(filterFacetRows.map((r) => r.batch))).sort((a, b) => a - b);
  const groups = Array.from(
    new Set(
      filterFacetRows
        .map((r) => r.group)
        .filter((g): g is string => typeof g === "string" && g.length > 0),
    ),
  ).sort((a, b) => a.localeCompare(b));
  const villages = Array.from(new Set(filterFacetRows.map((r) => r.village))).sort((a, b) =>
    a.localeCompare(b),
  );

  return {
    items: rows.map(mapParticipant),
    total: totalRow?.value ?? 0,
    page,
    pageSize,
    filterOptions: {
      batches,
      groups,
      villages,
    },
  };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getParticipantDetailRepo(
  db: Database,
  id: string,
): Promise<ParticipantDetailResult> {
  if (!UUID_PATTERN.test(id)) {
    throw new NotFoundError("Participant tidak ditemukan.");
  }

  // Single parallel round trip: participant profile + completed sessions anchored on session_participants.
  // PRD 5.9 & Stage 11: ONLY completed sessions count in history & statistics; enrolled participants
  // without an attendance row resolve to default "absent" without creating fake attendance rows.
  const [participantRows, rows] = await Promise.all([
    db.select().from(participants).where(eq(participants.id, id)).limit(1),
    db
      .select({
        sessionId: sessions.id,
        sessionName: sessions.sessionName,
        sessionDate: sessions.sessionDate,
        startTime: sessions.startTime,
        endTime: sessions.endTime,
        sessionStatus: sessions.status,
        attendanceStatus: attendance.attendanceStatus,
        stayedUntilEnd: attendance.stayedUntilEnd,
        recordedAt: attendance.recordedAt,
      })
      .from(sessionParticipants)
      .innerJoin(sessions, eq(sessionParticipants.sessionId, sessions.id))
      .leftJoin(
        attendance,
        and(
          eq(attendance.sessionId, sessionParticipants.sessionId),
          eq(attendance.participantId, sessionParticipants.participantId),
        ),
      )
      .where(and(eq(sessionParticipants.participantId, id), eq(sessions.status, "completed")))
      .orderBy(
        desc(sessions.sessionDate),
        sql`${sessions.startTime} DESC NULLS LAST`,
        desc(sessions.createdAt),
      ),
  ]);

  const [participant] = participantRows;
  if (!participant) {
    throw new NotFoundError("Participant tidak ditemukan.");
  }

  const normalizedRows = rows.map((r) => {
    const attendanceStatus = r.attendanceStatus ?? "absent";
    return {
      ...r,
      attendanceStatus,
      stayedUntilEnd: attendanceStatus === "present" ? r.stayedUntilEnd : null,
      recordedAt: r.recordedAt ? r.recordedAt.toISOString() : null,
    };
  });

  const metrics = summarizeAttendanceRows(normalizedRows);

  return {
    participant: mapParticipant(participant),
    summary: {
      ...metrics,
      completedSessions: metrics.totalSessions,
    },
    history: normalizedRows,
  };
}

export async function listParticipantSwitcherOptionsRepo(
  db: Database,
): Promise<ParticipantSwitcherOption[]> {
  return db
    .select({
      id: participants.id,
      participantId: participants.participantId,
      fullName: participants.fullName,
      batch: participants.batch,
      status: participants.status,
    })
    .from(participants)
    .orderBy(
      asc(NUMERIC_PARTICIPANT_ID_SORT),
      asc(participants.participantId),
      asc(participants.fullName),
    );
}

export async function resolveDefaultParticipantIdRepo(db: Database): Promise<string | null> {
  const [first] = await db
    .select({ id: participants.id })
    .from(participants)
    .orderBy(
      sql`CASE WHEN ${participants.status} = 'active' THEN 0 ELSE 1 END`,
      asc(NUMERIC_PARTICIPANT_ID_SORT),
      asc(participants.participantId),
      asc(participants.fullName),
    )
    .limit(1);

  return first?.id ?? null;
}

export async function createParticipantRepo(
  db: Database,
  actor: AuthenticatedActor,
  rawInput: CreateParticipantInput,
): Promise<ParticipantRecord> {
  const parsed = CreateParticipantInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Data participant tidak valid.");
  }

  const data = parsed.data;

  return db.transaction(async (tx) => {
    const operationalId = data.participantId
      ? normalizeParticipantId(data.participantId)
      : await generateNextParticipantId(tx);

    const [existing] = await tx
      .select({ id: participants.id })
      .from(participants)
      .where(eq(participants.participantId, operationalId))
      .limit(1);

    if (existing) {
      throw new DuplicateRecordError(`ID Participant "${operationalId}" sudah digunakan.`);
    }

    const [created] = await tx
      .insert(participants)
      .values({
        participantId: operationalId,
        fullName: data.fullName,
        batch: data.batch,
        group: data.group,
        village: data.village,
        qrToken: generateQrToken(),
        status: "active",
      })
      .returning();

    if (!created) {
      throw new Error("Gagal menyimpan participant.");
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "PARTICIPANT_CREATE",
      targetType: "participant",
      targetId: created.id,
      summary: `Menambahkan Participant ${created.participantId} (${created.fullName})`,
      beforeValue: null,
      afterValue: {
        participantId: created.participantId,
        fullName: created.fullName,
        batch: created.batch,
        group: created.group,
        village: created.village,
        status: created.status,
      },
    });

    return mapParticipant(created);
  });
}

export async function updateParticipantRepo(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  rawInput: UpdateParticipantInput,
): Promise<ParticipantRecord> {
  const parsed = UpdateParticipantInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Data participant tidak valid.");
  }

  const data = parsed.data;

  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(participants).where(eq(participants.id, id)).limit(1);

    if (!existing) {
      throw new NotFoundError("Participant tidak ditemukan.");
    }

    const normalizedId = normalizeParticipantId(data.participantId);

    const [duplicate] = await tx
      .select({ id: participants.id })
      .from(participants)
      .where(and(eq(participants.participantId, normalizedId), ne(participants.id, id)))
      .limit(1);

    if (duplicate) {
      throw new DuplicateRecordError(`ID Participant "${normalizedId}" sudah digunakan.`);
    }

    const [updated] = await tx
      .update(participants)
      .set({
        participantId: normalizedId,
        fullName: data.fullName,
        batch: data.batch,
        group: data.group,
        village: data.village,
        updatedAt: new Date(),
      })
      .where(eq(participants.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError("Participant tidak ditemukan.");
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "PARTICIPANT_UPDATE",
      targetType: "participant",
      targetId: updated.id,
      summary: `Memperbarui data Participant ${updated.participantId} (${updated.fullName})`,
      beforeValue: {
        participantId: existing.participantId,
        fullName: existing.fullName,
        batch: existing.batch,
        group: existing.group,
        village: existing.village,
      },
      afterValue: {
        participantId: updated.participantId,
        fullName: updated.fullName,
        batch: updated.batch,
        group: updated.group,
        village: updated.village,
      },
    });

    return mapParticipant(updated);
  });
}

export async function setParticipantStatusRepo(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  status: ParticipantStatus,
): Promise<ParticipantRecord> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(participants).where(eq(participants.id, id)).limit(1);

    if (!existing) {
      throw new NotFoundError("Participant tidak ditemukan.");
    }

    if (existing.status === status) {
      return mapParticipant(existing);
    }

    const [updated] = await tx
      .update(participants)
      .set({ status, updatedAt: new Date() })
      .where(eq(participants.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError("Participant tidak ditemukan.");
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: status === "active" ? "PARTICIPANT_ACTIVATE" : "PARTICIPANT_DEACTIVATE",
      targetType: "participant",
      targetId: updated.id,
      summary: `${status === "active" ? "Mengaktifkan" : "Menonaktifkan"} Participant ${updated.participantId} (${updated.fullName})`,
      beforeValue: { status: existing.status },
      afterValue: { status: updated.status },
    });

    return mapParticipant(updated);
  });
}

export async function regenerateQrTokenRepo(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
): Promise<ParticipantRecord> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(participants).where(eq(participants.id, id)).limit(1);

    if (!existing) {
      throw new NotFoundError("Participant tidak ditemukan.");
    }

    const nextToken = generateQrToken();
    const [updated] = await tx
      .update(participants)
      .set({ qrToken: nextToken, updatedAt: new Date() })
      .where(eq(participants.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError("Participant tidak ditemukan.");
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "PARTICIPANT_QR_REGENERATE",
      targetType: "participant",
      targetId: updated.id,
      summary: `Meregenerasi QR Token Participant ${updated.participantId} (${updated.fullName})`,
      beforeValue: { qrTokenPrefix: existing.qrToken.slice(0, 10) },
      afterValue: { qrTokenPrefix: updated.qrToken.slice(0, 10) },
    });

    return mapParticipant(updated);
  });
}

export async function deleteParticipantRepo(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(participants).where(eq(participants.id, id)).limit(1);

    if (!existing) {
      throw new NotFoundError("Participant tidak ditemukan.");
    }

    const [historyEnrollment] = await tx
      .select({ value: count() })
      .from(sessionParticipants)
      .where(eq(sessionParticipants.participantId, id));

    const [historyAttendance] = await tx
      .select({ value: count() })
      .from(attendance)
      .where(eq(attendance.participantId, id));

    if ((historyEnrollment?.value ?? 0) > 0 || (historyAttendance?.value ?? 0) > 0) {
      throw new ValidationError(
        "Participant yang memiliki riwayat Session tidak boleh dihapus permanen. Nonaktifkan Participant sebagai gantinya.",
      );
    }

    await tx.delete(participants).where(eq(participants.id, id));

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "PARTICIPANT_DELETE",
      targetType: "participant",
      targetId: existing.id,
      summary: `Menghapus Participant ${existing.participantId} (${existing.fullName})`,
      beforeValue: {
        participantId: existing.participantId,
        fullName: existing.fullName,
        batch: existing.batch,
        group: existing.group,
        village: existing.village,
      },
      afterValue: null,
    });

    return { id: existing.id };
  });
}
