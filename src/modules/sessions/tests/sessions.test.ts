import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditLogs } from "@/lib/db/schema";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { ForbiddenError, InvalidSessionStateError, ValidationError } from "@/lib/errors";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import {
  createSession,
  deleteSession,
  getSessionDetail,
  listSessions,
  transitionSessionStatus,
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

describe("sessions deep module", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("enrolls only Active Participants with initial Absent status and NULL stayedUntilEnd on creation", async () => {
    const created = await createSession(conn.db, PANITIA, {
      sessionName: "Pengajian Khusus Panitia",
      sessionDate: "2026-12-28",
      startTime: "19:30",
      endTime: "21:00",
    });

    // Seed has 7 active + 1 inactive participant -> only 7 must be enrolled
    expect(created.status).toBe("scheduled");
    expect(created.counts.totalParticipants).toBe(7);
    expect(created.counts.absent).toBe(7);
    expect(created.counts.present).toBe(0);

    const detail = await getSessionDetail(conn.db, PANITIA, created.id);
    expect(detail.participants.length).toBe(7);
    expect(detail.participants.every((p) => p.attendanceStatus === "absent")).toBe(true);
    expect(detail.participants.every((p) => p.stayedUntilEnd === null)).toBe(true);
    expect(detail.participants.some((p) => p.participantId === "GNS-08")).toBe(false);
  });

  it("enforces Session lifecycle and RBAC (Panitia start/complete; Admin cancel/delete)", async () => {
    const created = await createSession(conn.db, PANITIA, {
      sessionName: "Pengajian Lifecycle Test",
      sessionDate: "2026-12-29",
      startTime: "08:00",
      endTime: "10:00",
    });

    // Panitia cannot cancel or delete
    await expect(
      transitionSessionStatus(conn.db, PANITIA, created.id, "cancelled"),
    ).rejects.toThrow(ForbiddenError);
    await expect(deleteSession(conn.db, PANITIA, created.id)).rejects.toThrow(ForbiddenError);

    // Invalid jump scheduled -> completed must fail
    await expect(transitionSessionStatus(conn.db, ADMIN, created.id, "completed")).rejects.toThrow(
      InvalidSessionStateError,
    );

    // Panitia can start and complete
    const started = await transitionSessionStatus(conn.db, PANITIA, created.id, "ongoing");
    expect(started.status).toBe("ongoing");

    const completed = await transitionSessionStatus(conn.db, PANITIA, created.id, "completed");
    expect(completed.status).toBe("completed");

    // Completed session cannot be cancelled or deleted even by Admin
    await expect(transitionSessionStatus(conn.db, ADMIN, created.id, "cancelled")).rejects.toThrow(
      InvalidSessionStateError,
    );
    await expect(deleteSession(conn.db, ADMIN, created.id)).rejects.toThrow(
      InvalidSessionStateError,
    );

    const logs = await conn.db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.targetId, created.id));
    expect(logs.map((l) => l.action)).toEqual([
      "SESSION_CREATE",
      "SESSION_STATUS",
      "SESSION_STATUS",
    ]);
  });

  it("allows Admin to cancel scheduled session and delete cancelled/scheduled session", async () => {
    const created = await createSession(conn.db, ADMIN, {
      sessionName: "Pengajian Akan Dibatalkan",
      sessionDate: "2026-12-30",
      startTime: "08:00",
      endTime: "09:30",
    });

    const cancelled = await transitionSessionStatus(conn.db, ADMIN, created.id, "cancelled");
    expect(cancelled.status).toBe("cancelled");

    await deleteSession(conn.db, ADMIN, created.id);
    const remaining = await listSessions(conn.db, ADMIN, { search: "Pengajian Akan Dibatalkan" });
    expect(remaining.total).toBe(0);
  });

  it("supports full 24-hour session times (00:00 to 24:00) and rejects invalid times", async () => {
    const midnightSession = await createSession(conn.db, ADMIN, {
      sessionName: "Pengajian Malam Penuh",
      sessionDate: "2026-12-31",
      startTime: "21:30",
      endTime: "24:00",
    });

    expect(midnightSession.startTime?.slice(0, 5)).toBe("21:30");
    expect(midnightSession.endTime?.slice(0, 5)).toBe("24:00");

    await expect(
      createSession(conn.db, ADMIN, {
        sessionName: "Waktu Tidak Valid",
        sessionDate: "2026-12-31",
        startTime: "21:00",
        endTime: "24:30",
      }),
    ).rejects.toThrow(ValidationError);

    // New sessions MUST still provide both startTime and endTime (cannot be blank)
    await expect(
      createSession(conn.db, ADMIN, {
        sessionName: "Waktu Kosong Tidak Boleh",
        sessionDate: "2026-12-31",
        startTime: "",
        endTime: "",
      }),
    ).rejects.toThrow(ValidationError);
  });
});
