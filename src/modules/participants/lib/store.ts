import { and, asc, count, desc, eq, ilike, ne, or } from "drizzle-orm";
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
import {
  type CreateParticipantInput,
  CreateParticipantInputSchema,
  type ParticipantDetailResult,
  type ParticipantListFilters,
  type ParticipantListResult,
  type ParticipantRecord,
  type UpdateParticipantInput,
  UpdateParticipantInputSchema,
} from "../types";

function mapParticipant(row: ParticipantRow): ParticipantRecord {
  return {
    id: row.id,
    participantId: row.participantId,
    fullName: row.fullName,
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
    const match = /^GNS-(\d+)$/i.exec(row.participantId);
    if (match?.[1]) {
      const num = Number.parseInt(match[1], 10);
      if (num > maxNumber) {
        maxNumber = num;
      }
    }
  }
  return `GNS-${String(maxNumber + 1).padStart(4, "0")}`;
}

export async function listParticipantsRepo(
  db: Database,
  filters: ParticipantListFilters = {},
): Promise<ParticipantListResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  const conditions = [];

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

  const [totalRows, rows, distinctGroups, distinctVillages] = await Promise.all([
    db.select({ value: count() }).from(participants).where(whereClause),
    db
      .select()
      .from(participants)
      .where(whereClause)
      .orderBy(asc(participants.participantId), asc(participants.fullName))
      .limit(pageSize)
      .offset(offset),
    db
      .selectDistinct({ group: participants.group })
      .from(participants)
      .orderBy(asc(participants.group)),
    db
      .selectDistinct({ village: participants.village })
      .from(participants)
      .orderBy(asc(participants.village)),
  ]);
  const [totalRow] = totalRows;

  return {
    items: rows.map(mapParticipant),
    total: totalRow?.value ?? 0,
    page,
    pageSize,
    filterOptions: {
      groups: distinctGroups.map((r) => r.group),
      villages: distinctVillages.map((r) => r.village),
    },
  };
}

export async function getParticipantDetailRepo(
  db: Database,
  id: string,
): Promise<ParticipantDetailResult> {
  const [participant] = await db
    .select()
    .from(participants)
    .where(eq(participants.id, id))
    .limit(1);

  if (!participant) {
    throw new NotFoundError("Participant tidak ditemukan.");
  }

  const rows = await db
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
    .from(attendance)
    .innerJoin(sessions, eq(attendance.sessionId, sessions.id))
    .where(eq(attendance.participantId, id))
    .orderBy(desc(sessions.sessionDate), desc(sessions.startTime));

  // PRD 5.9: Only completed sessions count in Attendance Rate denominator.
  const completedRows = rows.filter((r) => r.sessionStatus === "completed");
  const present = completedRows.filter((r) => r.attendanceStatus === "present").length;
  const sick = completedRows.filter((r) => r.attendanceStatus === "sick").length;
  const excused = completedRows.filter((r) => r.attendanceStatus === "excused").length;
  const absent = completedRows.filter((r) => r.attendanceStatus === "absent").length;
  const stayedUntilEnd = completedRows.filter(
    (r) => r.attendanceStatus === "present" && r.stayedUntilEnd === true,
  ).length;

  const attendanceRate =
    completedRows.length === 0 ? null : Math.round((present / completedRows.length) * 1000) / 10;

  return {
    participant: mapParticipant(participant),
    summary: {
      completedSessions: completedRows.length,
      present,
      sick,
      excused,
      absent,
      stayedUntilEnd,
      attendanceRate,
    },
    history: rows.map((r) => ({
      ...r,
      recordedAt: r.recordedAt.toISOString(),
    })),
  };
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
    const operationalId = data.participantId ?? (await generateNextParticipantId(tx));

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

    const [duplicate] = await tx
      .select({ id: participants.id })
      .from(participants)
      .where(and(eq(participants.participantId, data.participantId), ne(participants.id, id)))
      .limit(1);

    if (duplicate) {
      throw new DuplicateRecordError(`ID Participant "${data.participantId}" sudah digunakan.`);
    }

    const [updated] = await tx
      .update(participants)
      .set({
        participantId: data.participantId,
        fullName: data.fullName,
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
        group: existing.group,
        village: existing.village,
      },
      afterValue: {
        participantId: updated.participantId,
        fullName: updated.fullName,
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
        group: existing.group,
        village: existing.village,
      },
      afterValue: null,
    });

    return { id: existing.id };
  });
}
