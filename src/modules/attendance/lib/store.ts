import { and, asc, eq, ne } from "drizzle-orm";
import type { Database } from "@/lib/db";
import { attendance, participants, sessionParticipants, sessions } from "@/lib/db/schema";
import {
  AttendanceConflictError,
  ForbiddenError,
  InvalidQrCodeError,
  InvalidSessionStateError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { recordAuditLog } from "@/modules/audit/server";
import {
  type AuthenticatedActor,
  canManageClosingRollCall,
  canMutateAttendance,
} from "@/modules/auth-access/permissions";
import {
  type AttendanceMutationResult,
  type ClosingRollCallResult,
  type RecordQrAttendanceInput,
  RecordQrAttendanceInputSchema,
  type UpdateAttendanceStatusInput,
  UpdateAttendanceStatusInputSchema,
  type UpdateStayedUntilEndInput,
  UpdateStayedUntilEndInputSchema,
} from "../types";

export async function recordQrAttendanceRepo(
  db: Database,
  actor: AuthenticatedActor,
  rawInput: RecordQrAttendanceInput,
): Promise<AttendanceMutationResult> {
  const parsed = RecordQrAttendanceInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new InvalidQrCodeError(parsed.error.issues[0]?.message ?? "QR Code tidak valid.");
  }

  const { sessionId, qrToken } = parsed.data;

  return db.transaction(async (tx) => {
    const [sessionRows, participantRows] = await Promise.all([
      tx.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1),
      tx
        .select({
          participant: participants,
          enrolledId: sessionParticipants.id,
          attendanceRow: attendance,
        })
        .from(participants)
        .leftJoin(
          sessionParticipants,
          and(
            eq(sessionParticipants.sessionId, sessionId),
            eq(sessionParticipants.participantId, participants.id),
          ),
        )
        .leftJoin(
          attendance,
          and(eq(attendance.sessionId, sessionId), eq(attendance.participantId, participants.id)),
        )
        .where(eq(participants.qrToken, qrToken))
        .limit(1),
    ]);

    const [sessionRow] = sessionRows;
    if (!sessionRow) {
      throw new NotFoundError("Session tidak ditemukan.");
    }

    if (sessionRow.status !== "ongoing") {
      if (sessionRow.status === "scheduled") {
        throw new InvalidSessionStateError(
          "Session masih Terjadwal. Mulai Session terlebih dahulu sebelum memindai QR.",
        );
      }
      if (sessionRow.status === "completed") {
        throw new InvalidSessionStateError(
          "Session sudah Selesai. Pemindaian QR tidak lagi diizinkan.",
        );
      }
      throw new InvalidSessionStateError(
        "Session telah Dibatalkan. Pemindaian QR tidak dapat dilakukan.",
      );
    }

    const [participantJoined] = participantRows;

    if (!participantJoined) {
      throw new InvalidQrCodeError("QR Code tidak valid atau token sudah diregenerasi.");
    }

    const {
      participant: participantRow,
      enrolledId,
      attendanceRow: existingAttendance,
    } = participantJoined;

    if (!enrolledId) {
      if (participantRow.status === "inactive") {
        throw new InvalidQrCodeError(
          `Participant ${participantRow.participantId} (${participantRow.fullName}) berstatus Nonaktif dan tidak terdaftar pada Session ini.`,
        );
      }
      throw new InvalidQrCodeError(
        `Participant ${participantRow.participantId} (${participantRow.fullName}) tidak terdaftar pada Session ini.`,
      );
    }

    if (existingAttendance?.attendanceStatus === "present") {
      throw new AttendanceConflictError(
        `${participantRow.fullName} (${participantRow.participantId}) sudah tercatat Present pada Session ini.`,
      );
    }

    const now = new Date();
    let updated: typeof attendance.$inferSelect | undefined;

    if (!existingAttendance) {
      // Enrolled in session_participants with no attendance row yet (virtual Absent) -> insert Present atomically.
      const [inserted] = await tx
        .insert(attendance)
        .values({
          sessionId,
          participantId: participantRow.id,
          attendanceStatus: "present",
          stayedUntilEnd: null,
          recordedBy: actor.id,
          recordedAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing()
        .returning();
      updated = inserted;
    } else {
      // Atomic conditional update prevents concurrent QR scan race conditions.
      const [modified] = await tx
        .update(attendance)
        .set({
          attendanceStatus: "present",
          stayedUntilEnd: null,
          recordedBy: actor.id,
          recordedAt: now,
          updatedAt: now,
        })
        .where(
          and(eq(attendance.id, existingAttendance.id), ne(attendance.attendanceStatus, "present")),
        )
        .returning();
      updated = modified;
    }

    if (!updated) {
      throw new AttendanceConflictError(
        `${participantRow.fullName} (${participantRow.participantId}) sudah tercatat Present pada Session ini.`,
      );
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "ATTENDANCE_STATUS",
      targetType: "attendance",
      targetId: updated.id,
      summary: `QR Attendance: ${participantRow.participantId} (${participantRow.fullName}) tercatat Present pada "${sessionRow.sessionName}"`,
      beforeValue: {
        attendanceStatus: existingAttendance?.attendanceStatus ?? "absent",
        stayedUntilEnd: existingAttendance?.stayedUntilEnd ?? null,
      },
      afterValue: {
        attendanceStatus: updated.attendanceStatus,
        stayedUntilEnd: updated.stayedUntilEnd,
        method: "qr",
      },
    });

    return {
      attendanceId: updated.id,
      sessionId: updated.sessionId,
      participantUuid: participantRow.id,
      participantId: participantRow.participantId,
      fullName: participantRow.fullName,
      group: participantRow.group,
      village: participantRow.village,
      attendanceStatus: updated.attendanceStatus,
      stayedUntilEnd: updated.stayedUntilEnd,
      recordedAt: updated.recordedAt.toISOString(),
    };
  });
}

export async function updateAttendanceStatusRepo(
  db: Database,
  actor: AuthenticatedActor,
  rawInput: UpdateAttendanceStatusInput,
): Promise<AttendanceMutationResult> {
  const parsed = UpdateAttendanceStatusInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Data attendance tidak valid.");
  }

  const { sessionId, participantUuid, attendanceStatus } = parsed.data;

  return db.transaction(async (tx) => {
    const [joined] = await tx
      .select({
        sessionRow: sessions,
        enrolledRow: sessionParticipants,
        attendanceRow: attendance,
        participant: participants,
      })
      .from(sessions)
      .leftJoin(
        sessionParticipants,
        and(
          eq(sessionParticipants.sessionId, sessions.id),
          eq(sessionParticipants.participantId, participantUuid),
        ),
      )
      .leftJoin(participants, eq(participants.id, sessionParticipants.participantId))
      .leftJoin(
        attendance,
        and(eq(attendance.sessionId, sessions.id), eq(attendance.participantId, participantUuid)),
      )
      .where(eq(sessions.id, sessionId))
      .limit(1);

    if (!joined) {
      throw new NotFoundError("Session tidak ditemukan.");
    }

    const { sessionRow, enrolledRow, attendanceRow: existing, participant } = joined;

    if (sessionRow.status === "cancelled") {
      throw new InvalidSessionStateError(
        "Attendance tidak dapat diubah pada Session yang telah Dibatalkan.",
      );
    }

    if (!canMutateAttendance(actor.role, sessionRow.status)) {
      throw new ForbiddenError(
        "Panitia hanya dapat mengubah Attendance ketika Session berstatus Berlangsung.",
      );
    }

    if (!enrolledRow || !participant) {
      throw new NotFoundError("Participant tidak terdaftar pada Session ini.");
    }

    const previousStatus = existing?.attendanceStatus ?? "absent";
    const previousStayed = existing?.stayedUntilEnd ?? null;

    // PRD 11.5 & 13.3:
    // - Changing status away from Present resets stayedUntilEnd to NULL.
    // - Changing status to Present never auto-sets TRUE or FALSE (stays NULL until confirmed).
    const nextStayedUntilEnd =
      attendanceStatus === "present"
        ? previousStatus === "present"
          ? previousStayed
          : null
        : null;

    if (
      existing &&
      existing.attendanceStatus === attendanceStatus &&
      existing.stayedUntilEnd === nextStayedUntilEnd
    ) {
      return {
        attendanceId: existing.id,
        sessionId: existing.sessionId,
        participantUuid: participant.id,
        participantId: participant.participantId,
        fullName: participant.fullName,
        group: participant.group,
        village: participant.village,
        attendanceStatus: existing.attendanceStatus,
        stayedUntilEnd: existing.stayedUntilEnd,
        recordedAt: existing.recordedAt.toISOString(),
      };
    }

    const now = new Date();
    const [updated] = existing
      ? await tx
          .update(attendance)
          .set({
            attendanceStatus,
            stayedUntilEnd: nextStayedUntilEnd,
            recordedBy: actor.id,
            recordedAt: attendanceStatus === "present" ? now : existing.recordedAt,
            updatedAt: now,
          })
          .where(eq(attendance.id, existing.id))
          .returning()
      : await tx
          .insert(attendance)
          .values({
            sessionId,
            participantId: participantUuid,
            attendanceStatus,
            stayedUntilEnd: nextStayedUntilEnd,
            recordedBy: actor.id,
            recordedAt: now,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: [attendance.sessionId, attendance.participantId],
            set: {
              attendanceStatus,
              stayedUntilEnd: nextStayedUntilEnd,
              recordedBy: actor.id,
              recordedAt: attendanceStatus === "present" ? now : attendance.recordedAt,
              updatedAt: now,
            },
          })
          .returning();

    if (!updated) {
      throw new NotFoundError("Record attendance tidak ditemukan.");
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: sessionRow.status === "completed" ? "ATTENDANCE_UPDATE" : "ATTENDANCE_STATUS",
      targetType: "attendance",
      targetId: updated.id,
      summary: `Mengubah Attendance ${participant.participantId} (${participant.fullName}) pada "${sessionRow.sessionName}" dari ${previousStatus} ke ${updated.attendanceStatus}`,
      beforeValue: {
        attendanceStatus: previousStatus,
        stayedUntilEnd: previousStayed,
      },
      afterValue: {
        attendanceStatus: updated.attendanceStatus,
        stayedUntilEnd: updated.stayedUntilEnd,
        method: "manual",
      },
    });

    return {
      attendanceId: updated.id,
      sessionId: updated.sessionId,
      participantUuid: participant.id,
      participantId: participant.participantId,
      fullName: participant.fullName,
      group: participant.group,
      village: participant.village,
      attendanceStatus: updated.attendanceStatus,
      stayedUntilEnd: updated.stayedUntilEnd,
      recordedAt: updated.recordedAt.toISOString(),
    };
  });
}

export async function updateStayedUntilEndRepo(
  db: Database,
  actor: AuthenticatedActor,
  rawInput: UpdateStayedUntilEndInput,
): Promise<AttendanceMutationResult> {
  const parsed = UpdateStayedUntilEndInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? "Data Stayed Until the End tidak valid.",
    );
  }

  const { sessionId, participantUuid, stayedUntilEnd } = parsed.data;

  return db.transaction(async (tx) => {
    const [joined] = await tx
      .select({
        sessionRow: sessions,
        enrolledRow: sessionParticipants,
        attendanceRow: attendance,
        participant: participants,
      })
      .from(sessions)
      .leftJoin(
        sessionParticipants,
        and(
          eq(sessionParticipants.sessionId, sessions.id),
          eq(sessionParticipants.participantId, participantUuid),
        ),
      )
      .leftJoin(participants, eq(participants.id, sessionParticipants.participantId))
      .leftJoin(
        attendance,
        and(eq(attendance.sessionId, sessions.id), eq(attendance.participantId, participantUuid)),
      )
      .where(eq(sessions.id, sessionId))
      .limit(1);

    if (!joined) {
      throw new NotFoundError("Session tidak ditemukan.");
    }

    const { sessionRow, enrolledRow, attendanceRow: existing, participant } = joined;

    if (sessionRow.status === "scheduled" || sessionRow.status === "cancelled") {
      throw new InvalidSessionStateError(
        "Closing Roll Call hanya dapat dilakukan pada Session Berlangsung (atau koreksi Admin saat Selesai).",
      );
    }

    if (!canManageClosingRollCall(actor.role, sessionRow.status)) {
      throw new ForbiddenError(
        "Panitia hanya dapat mengelola Closing Roll Call selama Session berstatus Berlangsung.",
      );
    }

    if (!enrolledRow || !participant) {
      throw new NotFoundError("Participant tidak terdaftar pada Session ini.");
    }

    // PRD 13.3: Stayed Until the End applies ONLY to Present participants.
    if (existing?.attendanceStatus !== "present") {
      throw new ValidationError(
        "Stayed Until the End hanya berlaku untuk Participant dengan status Present.",
      );
    }

    if (existing.stayedUntilEnd === stayedUntilEnd) {
      return {
        attendanceId: existing.id,
        sessionId: existing.sessionId,
        participantUuid: participant.id,
        participantId: participant.participantId,
        fullName: participant.fullName,
        group: participant.group,
        village: participant.village,
        attendanceStatus: existing.attendanceStatus,
        stayedUntilEnd: existing.stayedUntilEnd,
        recordedAt: existing.recordedAt.toISOString(),
      };
    }

    const [updated] = await tx
      .update(attendance)
      .set({
        stayedUntilEnd,
        recordedBy: actor.id,
        updatedAt: new Date(),
      })
      .where(eq(attendance.id, existing.id))
      .returning();

    if (!updated) {
      throw new NotFoundError("Record attendance tidak ditemukan.");
    }

    await recordAuditLog(tx, {
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: "ATTENDANCE_STAYED",
      targetType: "attendance",
      targetId: updated.id,
      summary: `Closing Roll Call: ${participant.participantId} (${participant.fullName}) pada "${sessionRow.sessionName}" disetel Stayed Until the End = ${String(stayedUntilEnd)}`,
      beforeValue: {
        attendanceStatus: existing.attendanceStatus,
        stayedUntilEnd: existing.stayedUntilEnd,
      },
      afterValue: {
        attendanceStatus: updated.attendanceStatus,
        stayedUntilEnd: updated.stayedUntilEnd,
      },
    });

    return {
      attendanceId: updated.id,
      sessionId: updated.sessionId,
      participantUuid: participant.id,
      participantId: participant.participantId,
      fullName: participant.fullName,
      group: participant.group,
      village: participant.village,
      attendanceStatus: updated.attendanceStatus,
      stayedUntilEnd: updated.stayedUntilEnd,
      recordedAt: updated.recordedAt.toISOString(),
    };
  });
}

export async function getClosingRollCallRepo(
  db: Database,
  sessionId: string,
): Promise<ClosingRollCallResult> {
  const [sessionRow] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);

  if (!sessionRow) {
    throw new NotFoundError("Session tidak ditemukan.");
  }

  const rows = await db
    .select({
      attendanceId: attendance.id,
      participantUuid: participants.id,
      participantId: participants.participantId,
      fullName: participants.fullName,
      group: participants.group,
      village: participants.village,
      stayedUntilEnd: attendance.stayedUntilEnd,
      recordedAt: attendance.recordedAt,
    })
    .from(attendance)
    .innerJoin(participants, eq(attendance.participantId, participants.id))
    .where(and(eq(attendance.sessionId, sessionId), eq(attendance.attendanceStatus, "present")))
    .orderBy(asc(participants.participantId), asc(participants.fullName));

  let confirmedTrue = 0;
  let confirmedFalse = 0;
  let unconfirmedCount = 0;

  for (const row of rows) {
    if (row.stayedUntilEnd === true) confirmedTrue += 1;
    else if (row.stayedUntilEnd === false) confirmedFalse += 1;
    else unconfirmedCount += 1;
  }

  return {
    sessionId: sessionRow.id,
    sessionName: sessionRow.sessionName,
    sessionStatus: sessionRow.status,
    totalPresent: rows.length,
    confirmedTrue,
    confirmedFalse,
    unconfirmedCount,
    isComplete: rows.length > 0 && unconfirmedCount === 0,
    participants: rows.map((row) => ({
      ...row,
      recordedAt: row.recordedAt.toISOString(),
    })),
  };
}
