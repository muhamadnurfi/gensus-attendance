import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditLogs } from "@/lib/db/schema";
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
import { regenerateParticipantQrToken } from "@/modules/participants/server";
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
};

const PANITIA: AuthenticatedActor = {
  id: DEV_SEED_IDS.panitiaActiveUserId,
  fullName: "Panitia Lapangan 1",
  email: "panitia1@gensus.local",
  username: "panitia1",
  role: "panitia",
  accountStatus: "active",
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

    expect(recorded.participantId).toBe("GNS-0004");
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
});
