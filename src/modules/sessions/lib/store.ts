import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, or } from "drizzle-orm";
import type { Database } from "@/lib/db";
import {
  attendance,
  authUsers,
  participants,
  type SessionStatus,
  sessionParticipants,
  sessions,
} from "@/lib/db/schema";
import { InvalidSessionStateError, NotFoundError, ValidationError } from "@/lib/errors";
import { recordAuditLog } from "@/modules/audit/server";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import {
  type CreateSessionInput,
  CreateSessionInputSchema,
  normalizeTime,
  type SessionDetailFilters,
  type SessionDetailResult,
  type SessionListFilters,
  type SessionListItem,
  type SessionListResult,
  type SessionSummaryCounts,
  type UpdateSessionInput,
  UpdateSessionInputSchema,
} from "../types";

const ALLOWED_TRANSITIONS: Record<SessionStatus, ReadonlyArray<SessionStatus>> = {
  scheduled: ["ongoing", "cancelled"],
  ongoing: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

function emptyCounts(): SessionSummaryCounts {
  return {
    totalParticipants: 0,
    present: 0,
    sick: 0,
    excused: 0,
    absent: 0,
    stayedTrue: 0,
    stayedFalse: 0,
    stayedUnconfirmed: 0,
    attendanceRate: null,
  };
}

function finalizeCounts(counts: SessionSummaryCounts): SessionSummaryCounts {
  const rate =
    counts.totalParticipants === 0
      ? null
      : Math.round((counts.present / counts.totalParticipants) * 1000) / 10;
  return { ...counts, attendanceRate: rate };
}

async function computeCountsBySessionIds(
  db: Database,
  sessionIds: string[],
): Promise<Map<string, SessionSummaryCounts>> {
  const map = new Map<string, SessionSummaryCounts>();
  for (const id of sessionIds) {
    map.set(id, emptyCounts());
  }
  if (sessionIds.length === 0) {
    return map;
  }

  const rows = await db
    .select({
      sessionId: sessionParticipants.sessionId,
      status: attendance.attendanceStatus,
      stayedUntilEnd: attendance.stayedUntilEnd,
    })
    .from(sessionParticipants)
    .leftJoin(
      attendance,
      and(
        eq(attendance.sessionId, sessionParticipants.sessionId),
        eq(attendance.participantId, sessionParticipants.participantId),
      ),
    )
    .where(inArray(sessionParticipants.sessionId, sessionIds));

  for (const row of rows) {
    const entry = map.get(row.sessionId) ?? emptyCounts();
    entry.totalParticipants += 1;
    if (row.status === "present") {
      entry.present += 1;
      if (row.stayedUntilEnd === true) entry.stayedTrue += 1;
      else if (row.stayedUntilEnd === false) entry.stayedFalse += 1;
      else entry.stayedUnconfirmed += 1;
    } else if (row.status === "sick") {
      entry.sick += 1;
    } else if (row.status === "excused") {
      entry.excused += 1;
    } else {
      entry.absent += 1;
    }
    map.set(row.sessionId, entry);
  }

  for (const [id, entry] of map.entries()) {
    map.set(id, finalizeCounts(entry));
  }

  return map;
}

export async function listSessionsRepo(
  db: Database,
  filters: SessionListFilters = {},
): Promise<SessionListResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  const conditions = [];
  if (filters.status) {
    conditions.push(eq(sessions.status, filters.status));
  }
  if (filters.dateFrom) {
    conditions.push(gte(sessions.sessionDate, filters.dateFrom));
  }
  if (filters.dateTo) {
    conditions.push(lte(sessions.sessionDate, filters.dateTo));
  }
  const trimmed = filters.search?.trim();
  if (trimmed) {
    conditions.push(ilike(sessions.sessionName, `%${trimmed}%`));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const orderByClauses =
    filters.sort === "oldest"
      ? [asc(sessions.sessionDate), asc(sessions.startTime)]
      : [desc(sessions.sessionDate), desc(sessions.startTime)];

  const [totalRows, rows] = await Promise.all([
    db.select({ value: count() }).from(sessions).where(whereClause),
    db
      .select({
        id: sessions.id,
        sessionName: sessions.sessionName,
        sessionDate: sessions.sessionDate,
        startTime: sessions.startTime,
        endTime: sessions.endTime,
        status: sessions.status,
        createdBy: sessions.createdBy,
        createdByName: authUsers.name,
        createdAt: sessions.createdAt,
        updatedAt: sessions.updatedAt,
      })
      .from(sessions)
      .innerJoin(authUsers, eq(sessions.createdBy, authUsers.id))
      .where(whereClause)
      .orderBy(...orderByClauses)
      .limit(pageSize)
      .offset(offset),
  ]);
  const [totalRow] = totalRows;

  const countsMap = await computeCountsBySessionIds(
    db,
    rows.map((r) => r.id),
  );

  const items: SessionListItem[] = rows.map((row) => ({
    id: row.id,
    sessionName: row.sessionName,
    sessionDate: row.sessionDate,
    startTime: row.startTime,
    endTime: row.endTime,
    status: row.status,
    createdBy: row.createdBy,
    createdByName: row.createdByName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    counts: countsMap.get(row.id) ?? emptyCounts(),
  }));

  return {
    items,
    total: totalRow?.value ?? 0,
    page,
    pageSize,
  };
}

export async function createSessionRepo(
  db: Database,
  actor: AuthenticatedActor,
  rawInput: CreateSessionInput,
): Promise<SessionListItem> {
  const parsed = CreateSessionInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Data Session tidak valid.");
  }

  const data = parsed.data;
  const startTime = normalizeTime(data.startTime);
  const endTime = normalizeTime(data.endTime);

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(sessions)
      .values({
        sessionName: data.sessionName,
        sessionDate: data.sessionDate,
        startTime,
        endTime,
        status: "scheduled",
        createdBy: actor.id,
      })
      .returning();

    if (!created) {
      throw new Error("Gagal membuat Session.");
    }

    // PRD 11.4: Enroll every Active Participant and initialize Attendance as Absent (stayedUntilEnd = NULL).
    const activeParticipants = await tx
      .select({ id: participants.id })
      .from(participants)
      .where(eq(participants.status, "active"));

    if (activeParticipants.length > 0) {
      await tx.insert(sessionParticipants).values(
        activeParticipants.map((p) => ({
          sessionId: created.id,
          participantId: p.id,
        })),
      );

      await tx.insert(attendance).values(
        activeParticipants.map((p) => ({
          sessionId: created.id,
          participantId: p.id,
          attendanceStatus: "absent" as const,
          stayedUntilEnd: null,
          recordedBy: actor.id,
        })),
      );
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "SESSION_CREATE",
      targetType: "session",
      targetId: created.id,
      summary: `Membuat Session "${created.sessionName}" (${created.sessionDate}) dengan ${activeParticipants.length} Participant aktif`,
      beforeValue: null,
      afterValue: {
        sessionName: created.sessionName,
        sessionDate: created.sessionDate,
        startTime: created.startTime,
        endTime: created.endTime,
        status: created.status,
        enrolledParticipants: activeParticipants.length,
      },
    });

    const total = activeParticipants.length;
    return {
      id: created.id,
      sessionName: created.sessionName,
      sessionDate: created.sessionDate,
      startTime: created.startTime,
      endTime: created.endTime,
      status: created.status,
      createdBy: created.createdBy,
      createdByName: actor.fullName,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
      counts: finalizeCounts({
        ...emptyCounts(),
        totalParticipants: total,
        absent: total,
      }),
    };
  });
}

export async function updateSessionRepo(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  rawInput: UpdateSessionInput,
): Promise<SessionListItem> {
  const parsed = UpdateSessionInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Data Session tidak valid.");
  }

  const data = parsed.data;
  const startTime = normalizeTime(data.startTime);
  const endTime = normalizeTime(data.endTime);

  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(sessions).where(eq(sessions.id, id)).limit(1);
    if (!existing) {
      throw new NotFoundError("Session tidak ditemukan.");
    }

    if (existing.status === "cancelled") {
      throw new InvalidSessionStateError("Session yang sudah dibatalkan tidak dapat diubah.");
    }

    const [updated] = await tx
      .update(sessions)
      .set({
        sessionName: data.sessionName,
        sessionDate: data.sessionDate,
        startTime,
        endTime,
        updatedAt: new Date(),
      })
      .where(eq(sessions.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError("Session tidak ditemukan.");
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "SESSION_UPDATE",
      targetType: "session",
      targetId: updated.id,
      summary: `Memperbarui Session "${updated.sessionName}"`,
      beforeValue: {
        sessionName: existing.sessionName,
        sessionDate: existing.sessionDate,
        startTime: existing.startTime,
        endTime: existing.endTime,
      },
      afterValue: {
        sessionName: updated.sessionName,
        sessionDate: updated.sessionDate,
        startTime: updated.startTime,
        endTime: updated.endTime,
      },
    });

    const [creator] = await tx
      .select({ name: authUsers.name })
      .from(authUsers)
      .where(eq(authUsers.id, updated.createdBy))
      .limit(1);
    const countsMap = await computeCountsBySessionIds(tx, [updated.id]);

    return {
      id: updated.id,
      sessionName: updated.sessionName,
      sessionDate: updated.sessionDate,
      startTime: updated.startTime,
      endTime: updated.endTime,
      status: updated.status,
      createdBy: updated.createdBy,
      createdByName: creator?.name ?? actor.fullName,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      counts: countsMap.get(updated.id) ?? emptyCounts(),
    };
  });
}

export async function transitionSessionStatusRepo(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  nextStatus: SessionStatus,
): Promise<SessionListItem> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(sessions).where(eq(sessions.id, id)).limit(1);
    if (!existing) {
      throw new NotFoundError("Session tidak ditemukan.");
    }

    if (!ALLOWED_TRANSITIONS[existing.status].includes(nextStatus)) {
      throw new InvalidSessionStateError(
        `Perubahan status Session dari "${existing.status}" ke "${nextStatus}" tidak diizinkan.`,
      );
    }

    const [updated] = await tx
      .update(sessions)
      .set({
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(sessions.id, id))
      .returning();

    if (!updated) {
      throw new NotFoundError("Session tidak ditemukan.");
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: nextStatus === "cancelled" ? "SESSION_CANCEL" : "SESSION_STATUS",
      targetType: "session",
      targetId: updated.id,
      summary: `Mengubah status Session "${updated.sessionName}" dari ${existing.status} menjadi ${nextStatus}`,
      beforeValue: { status: existing.status },
      afterValue: { status: updated.status },
    });

    const [creator] = await tx
      .select({ name: authUsers.name })
      .from(authUsers)
      .where(eq(authUsers.id, updated.createdBy))
      .limit(1);
    const countsMap = await computeCountsBySessionIds(tx, [updated.id]);

    return {
      id: updated.id,
      sessionName: updated.sessionName,
      sessionDate: updated.sessionDate,
      startTime: updated.startTime,
      endTime: updated.endTime,
      status: updated.status,
      createdBy: updated.createdBy,
      createdByName: creator?.name ?? actor.fullName,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
      counts: countsMap.get(updated.id) ?? emptyCounts(),
    };
  });
}

export async function deleteSessionRepo(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(sessions).where(eq(sessions.id, id)).limit(1);
    if (!existing) {
      throw new NotFoundError("Session tidak ditemukan.");
    }

    // PRD 11.6: Completed (and Ongoing) sessions cannot be deleted through normal flow.
    if (existing.status !== "scheduled" && existing.status !== "cancelled") {
      throw new InvalidSessionStateError(
        "Hanya Session berstatus Terjadwal atau Dibatalkan yang dapat dihapus.",
      );
    }

    await tx.delete(sessions).where(eq(sessions.id, id));

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "SESSION_DELETE",
      targetType: "session",
      targetId: existing.id,
      summary: `Menghapus Session "${existing.sessionName}" (${existing.sessionDate})`,
      beforeValue: {
        sessionName: existing.sessionName,
        sessionDate: existing.sessionDate,
        status: existing.status,
      },
      afterValue: null,
    });

    return { id: existing.id };
  });
}

export async function getSessionDetailRepo(
  db: Database,
  id: string,
  filters: SessionDetailFilters = {},
): Promise<SessionDetailResult> {
  const conditions = [eq(sessionParticipants.sessionId, id)];
  if (filters.attendanceStatus === "absent") {
    conditions.push(
      or(eq(attendance.attendanceStatus, "absent"), isNull(attendance.attendanceStatus)) ??
        eq(sessionParticipants.sessionId, id),
    );
  } else if (filters.attendanceStatus) {
    conditions.push(eq(attendance.attendanceStatus, filters.attendanceStatus));
  }
  const trimmed = filters.search?.trim();
  if (trimmed) {
    const pattern = `%${trimmed}%`;
    conditions.push(
      or(ilike(participants.participantId, pattern), ilike(participants.fullName, pattern)) ??
        eq(sessionParticipants.sessionId, id),
    );
  }

  const [sessionRows, countsMap, participantRows] = await Promise.all([
    db
      .select({
        id: sessions.id,
        sessionName: sessions.sessionName,
        sessionDate: sessions.sessionDate,
        startTime: sessions.startTime,
        endTime: sessions.endTime,
        status: sessions.status,
        createdBy: sessions.createdBy,
        createdByName: authUsers.name,
        createdAt: sessions.createdAt,
        updatedAt: sessions.updatedAt,
      })
      .from(sessions)
      .innerJoin(authUsers, eq(sessions.createdBy, authUsers.id))
      .where(eq(sessions.id, id))
      .limit(1),
    computeCountsBySessionIds(db, [id]),
    db
      .select({
        attendanceId: attendance.id,
        participantUuid: participants.id,
        participantId: participants.participantId,
        fullName: participants.fullName,
        group: participants.group,
        village: participants.village,
        participantStatus: participants.status,
        attendanceStatus: attendance.attendanceStatus,
        stayedUntilEnd: attendance.stayedUntilEnd,
        recordedAt: attendance.recordedAt,
      })
      .from(sessionParticipants)
      .innerJoin(participants, eq(sessionParticipants.participantId, participants.id))
      .leftJoin(
        attendance,
        and(
          eq(attendance.sessionId, sessionParticipants.sessionId),
          eq(attendance.participantId, sessionParticipants.participantId),
        ),
      )
      .where(and(...conditions))
      .orderBy(asc(participants.participantId), asc(participants.fullName)),
  ]);

  const [sessionRow] = sessionRows;
  if (!sessionRow) {
    throw new NotFoundError("Session tidak ditemukan.");
  }

  return {
    session: {
      id: sessionRow.id,
      sessionName: sessionRow.sessionName,
      sessionDate: sessionRow.sessionDate,
      startTime: sessionRow.startTime,
      endTime: sessionRow.endTime,
      status: sessionRow.status,
      createdBy: sessionRow.createdBy,
      createdByName: sessionRow.createdByName,
      createdAt: sessionRow.createdAt.toISOString(),
      updatedAt: sessionRow.updatedAt.toISOString(),
      counts: countsMap.get(id) ?? emptyCounts(),
    },
    participants: participantRows.map((row) => {
      const attendanceStatus = row.attendanceStatus ?? "absent";
      return {
        ...row,
        attendanceId: row.attendanceId ?? null,
        attendanceStatus,
        stayedUntilEnd: attendanceStatus === "present" ? row.stayedUntilEnd : null,
        recordedAt: row.recordedAt ? row.recordedAt.toISOString() : null,
      };
    }),
  };
}
