import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { attendance, auditLogs } from "@/lib/db/schema";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import {
  AttendanceConflictError,
  ForbiddenError,
  InvalidQrCodeError,
  InvalidSessionStateError,
  ValidationError,
} from "@/lib/errors";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import { getParticipantDetail, regenerateParticipantQrToken } from "@/modules/participants/server";
import {
  getAdminDashboard,
  getMonthlyRecap,
  getPanitiaDashboard,
  getSessionHistory,
} from "@/modules/reports/server";
import { getSessionDetail } from "@/modules/sessions/server";
import {
  getClosingRollCall,
  recordQrAttendance,
  updateAttendanceStatus,
  updateStayedUntilEnd,
} from "../server";

const ADMIN: AuthenticatedActor = {
  id: DEV_SEED_IDS.adminUserId,
  fullName: "Admin GENSUS",
  email: "admin@gensus.local",
  username: "admin",
  role: "admin",
  accountStatus: "active",
  mustChangePassword: false,
};

const PANITIA: AuthenticatedActor = {
  id: DEV_SEED_IDS.panitiaActiveUserId,
  fullName: "Panitia Lapangan 1",
  email: "panitia1@gensus.local",
  username: "panitia1",
  role: "panitia",
  accountStatus: "active",
  mustChangePassword: false,
};

describe("attendance deep module — QR Attendance & validation (PRD 12.2–12.5)", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("marks enrolled Absent participant as Present via valid QR token and rejects duplicate scans", async () => {
    // In seed, p4 is enrolled as Absent on the ongoing session
    const recorded = await recordQrAttendance(conn.db, PANITIA, {
      sessionId: DEV_SEED_IDS.sessions.ongoing,
      qrToken: "qr-dev-gns-0004-v1",
    });

    expect(recorded.participantId).toBe("GNS-04");
    expect(recorded.attendanceStatus).toBe("present");
    expect(recorded.stayedUntilEnd).toBeNull();

    // Scanning the same QR token again must be rejected as duplicate conflict
    await expect(
      recordQrAttendance(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        qrToken: "qr-dev-gns-0004-v1",
      }),
    ).rejects.toThrow(AttendanceConflictError);

    const logs = await conn.db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.targetId, recorded.attendanceId));
    expect(logs.map((l) => l.action)).toContain("ATTENDANCE_STATUS");
  });

  it("rejects invalid QR tokens, old tokens after regeneration, unenrolled inactive participants, and non-ongoing sessions", async () => {
    // Unknown token
    await expect(
      recordQrAttendance(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        qrToken: "non-existent-token",
      }),
    ).rejects.toThrow(InvalidQrCodeError);

    // Regenerating token must invalidate old token immediately
    const regenerated = await regenerateParticipantQrToken(
      conn.db,
      ADMIN,
      DEV_SEED_IDS.participants.p5,
    );
    await expect(
      recordQrAttendance(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        qrToken: "qr-dev-gns-0005-v1",
      }),
    ).rejects.toThrow(InvalidQrCodeError);

    // New token succeeds
    const valid = await recordQrAttendance(conn.db, PANITIA, {
      sessionId: DEV_SEED_IDS.sessions.ongoing,
      qrToken: regenerated.qrToken,
    });
    expect(valid.attendanceStatus).toBe("present");

    // Inactive participant not enrolled in ongoing session
    await expect(
      recordQrAttendance(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        qrToken: "qr-dev-gns-0008-v1",
      }),
    ).rejects.toThrow(InvalidQrCodeError);

    // Scheduled and Completed sessions must reject QR scan
    await expect(
      recordQrAttendance(conn.db, ADMIN, {
        sessionId: DEV_SEED_IDS.sessions.scheduled,
        qrToken: "qr-dev-gns-0004-v1",
      }),
    ).rejects.toThrow(InvalidSessionStateError);

    await expect(
      recordQrAttendance(conn.db, ADMIN, {
        sessionId: DEV_SEED_IDS.sessions.completed,
        qrToken: "qr-dev-gns-0006-v1",
      }),
    ).rejects.toThrow(InvalidSessionStateError);
  });

  it("handles concurrent QR scans safely so only one succeeds and the second gets AttendanceConflictError", async () => {
    const results = await Promise.allSettled([
      recordQrAttendance(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        qrToken: "qr-dev-gns-0006-v1",
      }),
      recordQrAttendance(conn.db, ADMIN, {
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        qrToken: "qr-dev-gns-0006-v1",
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    if (rejected[0]?.status === "rejected") {
      expect(rejected[0].reason).toBeInstanceOf(AttendanceConflictError);
    }
  });
});

describe("attendance deep module — Manual Attendance, Closing Roll Call & Stayed Until the End (PRD 11.5 & 13)", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("enforces Manual Attendance RBAC and resets stayedUntilEnd to NULL when changing away from Present", async () => {
    // Panitia forbidden on Scheduled and Completed sessions
    await expect(
      updateAttendanceStatus(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.scheduled,
        participantUuid: DEV_SEED_IDS.participants.p1,
        attendanceStatus: "excused",
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      updateAttendanceStatus(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.completed,
        participantUuid: DEV_SEED_IDS.participants.p6,
        attendanceStatus: "sick",
      }),
    ).rejects.toThrow(ForbiddenError);

    // Admin CAN update Attendance on Completed session (logged as ATTENDANCE_UPDATE)
    // p1 was Present + stayedUntilEnd = true; changing to Sick MUST reset stayedUntilEnd to NULL
    const corrected = await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: DEV_SEED_IDS.sessions.completed,
      participantUuid: DEV_SEED_IDS.participants.p1,
      attendanceStatus: "sick",
    });
    expect(corrected.attendanceStatus).toBe("sick");
    expect(corrected.stayedUntilEnd).toBeNull();

    const logs = await conn.db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.targetId, corrected.attendanceId));
    expect(logs.map((l) => l.action)).toContain("ATTENDANCE_UPDATE");
  });

  it("manages 3-state Closing Roll Call (TRUE/FALSE/NULL), keeps early leavers Present, and enforces RBAC", async () => {
    // Ongoing session has 3 Present (p1, p2, p3) all with stayedUntilEnd = null
    const initialRollCall = await getClosingRollCall(
      conn.db,
      PANITIA,
      DEV_SEED_IDS.sessions.ongoing,
    );
    expect(initialRollCall.totalPresent).toBe(3);
    expect(initialRollCall.unconfirmedCount).toBe(3);
    expect(initialRollCall.isComplete).toBe(false);

    // Confirm p1 stayed until end (TRUE), p2 left early (FALSE — remains Present!), p3 stayed (TRUE)
    const p1Res = await updateStayedUntilEnd(conn.db, PANITIA, {
      sessionId: DEV_SEED_IDS.sessions.ongoing,
      participantUuid: DEV_SEED_IDS.participants.p1,
      stayedUntilEnd: true,
    });
    const p2Res = await updateStayedUntilEnd(conn.db, PANITIA, {
      sessionId: DEV_SEED_IDS.sessions.ongoing,
      participantUuid: DEV_SEED_IDS.participants.p2,
      stayedUntilEnd: false,
    });
    await updateStayedUntilEnd(conn.db, PANITIA, {
      sessionId: DEV_SEED_IDS.sessions.ongoing,
      participantUuid: DEV_SEED_IDS.participants.p3,
      stayedUntilEnd: true,
    });

    expect(p1Res.stayedUntilEnd).toBe(true);
    expect(p2Res.stayedUntilEnd).toBe(false);
    expect(p2Res.attendanceStatus).toBe("present"); // Early leaver remains Present!

    const finalRollCall = await getClosingRollCall(conn.db, PANITIA, DEV_SEED_IDS.sessions.ongoing);
    expect(finalRollCall.confirmedTrue).toBe(2);
    expect(finalRollCall.confirmedFalse).toBe(1);
    expect(finalRollCall.unconfirmedCount).toBe(0);
    expect(finalRollCall.isComplete).toBe(true);

    // Reject setting stayedUntilEnd for an Absent participant (p4)
    await expect(
      updateStayedUntilEnd(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        participantUuid: DEV_SEED_IDS.participants.p4,
        stayedUntilEnd: true,
      }),
    ).rejects.toThrow(ValidationError);

    // Panitia cannot modify Closing Roll Call on Completed session, but Admin can
    await expect(
      updateStayedUntilEnd(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.completed,
        participantUuid: DEV_SEED_IDS.participants.p3,
        stayedUntilEnd: true,
      }),
    ).rejects.toThrow(ForbiddenError);

    const adminCorrection = await updateStayedUntilEnd(conn.db, ADMIN, {
      sessionId: DEV_SEED_IDS.sessions.completed,
      participantUuid: DEV_SEED_IDS.participants.p3,
      stayedUntilEnd: true,
    });
    expect(adminCorrection.stayedUntilEnd).toBe(true);
  });

  it("treats enrolled participants without an attendance row as default Absent across all views and supports QR/manual upsert", async () => {
    // Delete p4's attendance row on ongoing & completed sessions while keeping p4 enrolled in session_participants
    await conn.db
      .delete(attendance)
      .where(
        and(
          eq(attendance.sessionId, DEV_SEED_IDS.sessions.ongoing),
          eq(attendance.participantId, DEV_SEED_IDS.participants.p4),
        ),
      );
    await conn.db
      .delete(attendance)
      .where(
        and(
          eq(attendance.sessionId, DEV_SEED_IDS.sessions.completed),
          eq(attendance.participantId, DEV_SEED_IDS.participants.p4),
        ),
      );

    // 1. Session detail includes p4 as default Absent (and excludes inactive p8Inactive who is not enrolled)
    const ongoingDetail = await getSessionDetail(conn.db, ADMIN, DEV_SEED_IDS.sessions.ongoing);
    expect(ongoingDetail.session.counts.totalParticipants).toBe(7);
    expect(ongoingDetail.participants.length).toBe(7);
    expect(
      ongoingDetail.participants.some(
        (r) => r.participantUuid === DEV_SEED_IDS.participants.p8Inactive,
      ),
    ).toBe(false);

    const p4Row = ongoingDetail.participants.find(
      (r) => r.participantUuid === DEV_SEED_IDS.participants.p4,
    );
    expect(p4Row).toMatchObject({
      attendanceId: null,
      attendanceStatus: "absent",
      stayedUntilEnd: null,
      recordedAt: null,
    });

    // 2. Server-side filter for Absent returns p4 as well
    const absentFiltered = await getSessionDetail(conn.db, ADMIN, DEV_SEED_IDS.sessions.ongoing, {
      attendanceStatus: "absent",
    });
    expect(
      absentFiltered.participants.some((r) => r.participantUuid === DEV_SEED_IDS.participants.p4),
    ).toBe(true);

    // 3. Closing Roll Call excludes virtual-Absent p4, and updateStayedUntilEnd throws ValidationError
    const rollCall = await getClosingRollCall(conn.db, PANITIA, DEV_SEED_IDS.sessions.ongoing);
    expect(
      rollCall.participants.some((r) => r.participantUuid === DEV_SEED_IDS.participants.p4),
    ).toBe(false);
    await expect(
      updateStayedUntilEnd(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        participantUuid: DEV_SEED_IDS.participants.p4,
        stayedUntilEnd: true,
      }),
    ).rejects.toThrow(ValidationError);

    // 4. Session History, Monthly Recap, Participant Detail, and Dashboards all count p4 as Absent
    const [history, recap, p4Detail, adminDash, panitiaDash] = await Promise.all([
      getSessionHistory(conn.db, ADMIN, { page: 1, pageSize: 10 }),
      getMonthlyRecap(conn.db, ADMIN, { month: 12, year: 2026 }),
      getParticipantDetail(conn.db, ADMIN, DEV_SEED_IDS.participants.p4),
      getAdminDashboard(conn.db, ADMIN, new Date("2026-12-20T12:00:00.000Z")),
      getPanitiaDashboard(conn.db, PANITIA),
    ]);

    const completedHist = history.items.find((s) => s.id === DEV_SEED_IDS.sessions.completed);
    expect(completedHist?.totalParticipants).toBe(8);
    expect(completedHist?.absent).toBe(2); // p6 explicit + p4 virtual Absent

    const p4RecapRow = recap.rows.find((r) => r.participantUuid === DEV_SEED_IDS.participants.p4);
    expect(p4RecapRow?.totalSessions).toBe(1);
    expect(p4RecapRow?.totalAbsent).toBe(1);

    const p4CompletedEntry = p4Detail.history.find(
      (h) => h.sessionId === DEV_SEED_IDS.sessions.completed,
    );
    expect(p4CompletedEntry).toMatchObject({ attendanceStatus: "absent", recordedAt: null });
    expect(p4Detail.summary.completedSessions).toBe(1);
    expect(p4Detail.summary.absent).toBe(1);

    expect(adminDash.ongoingSession?.totalParticipants).toBe(7);
    expect(panitiaDash.activeSession?.totalParticipants).toBe(7);

    // 5. QR scan on ongoing session upserts Present cleanly for virtual-Absent p4, then rejects duplicate
    const qrResult = await recordQrAttendance(conn.db, PANITIA, {
      sessionId: DEV_SEED_IDS.sessions.ongoing,
      qrToken: "qr-dev-gns-0004-v1",
    });
    expect(qrResult.attendanceStatus).toBe("present");
    expect(qrResult.attendanceId).toBeTruthy();

    await expect(
      recordQrAttendance(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        qrToken: "qr-dev-gns-0004-v1",
      }),
    ).rejects.toThrow(AttendanceConflictError);

    // 6. Manual edit on completed session: Panitia forbidden, Admin upserts Excused cleanly + Audit Log
    await expect(
      updateAttendanceStatus(conn.db, PANITIA, {
        sessionId: DEV_SEED_IDS.sessions.completed,
        participantUuid: DEV_SEED_IDS.participants.p4,
        attendanceStatus: "excused",
      }),
    ).rejects.toThrow(ForbiddenError);

    const adminUpsert = await updateAttendanceStatus(conn.db, ADMIN, {
      sessionId: DEV_SEED_IDS.sessions.completed,
      participantUuid: DEV_SEED_IDS.participants.p4,
      attendanceStatus: "excused",
    });
    expect(adminUpsert.attendanceStatus).toBe("excused");
    expect(adminUpsert.stayedUntilEnd).toBeNull();
    expect(adminUpsert.attendanceId).toBeTruthy();

    const upsertLogs = await conn.db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.targetId, adminUpsert.attendanceId));
    expect(upsertLogs.map((l) => l.action)).toContain("ATTENDANCE_UPDATE");
  });
});
