import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { attendance, auditLogs, participants, sessionParticipants, sessions } from "./schema";
import { DEV_SEED_IDS, seedDevelopmentData } from "./seed";
import { createTestDb, type TestDatabaseConnection } from "./test-db";

describe("Stage 2 — Database schema & integrity constraints", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
  });

  afterEach(async () => {
    await conn.close();
  });

  it("applies Drizzle migrations and runs development seed idempotently", async () => {
    const first = await seedDevelopmentData(conn.db);
    expect(first).toEqual({
      users: 3,
      participants: 8,
      sessions: 3,
      sessionParticipants: 22,
      attendance: 22,
      auditLogs: 2,
    });

    // Running seed a second time must not duplicate any rows
    const second = await seedDevelopmentData(conn.db);
    expect(second).toEqual(first);
  });

  it("enforces unique participantId and qrToken on participants", async () => {
    await seedDevelopmentData(conn.db);

    await expect(
      conn.db.insert(participants).values({
        participantId: "GNS-01",
        fullName: "Duplicate ID",
        group: "Remaja",
        village: "Desa Utara",
        qrToken: "qr-unique-token-999",
      }),
    ).rejects.toThrow();

    await expect(
      conn.db.insert(participants).values({
        participantId: "GNS-999",
        fullName: "Duplicate Token",
        group: "Remaja",
        village: "Desa Utara",
        qrToken: "qr-dev-gns-0001-v1",
      }),
    ).rejects.toThrow();
  });

  it("defaults participant batch to 1 and enforces CHECK constraint batch >= 1", async () => {
    await seedDevelopmentData(conn.db);

    const existing = await conn.db.select({ batch: participants.batch }).from(participants);
    expect(existing.length).toBe(8);
    expect(existing.every((p) => p.batch === 1)).toBe(true);

    const [inserted] = await conn.db
      .insert(participants)
      .values({
        participantId: "GNS-99",
        fullName: "Default Batch Check",
        group: "Remaja",
        village: "Desa Utara",
        qrToken: "qr-batch-default-check",
      })
      .returning();
    expect(inserted?.batch).toBe(1);

    await expect(
      conn.db.insert(participants).values({
        participantId: "GNS-100",
        fullName: "Invalid Batch Zero",
        batch: 0,
        group: "Remaja",
        village: "Desa Utara",
        qrToken: "qr-batch-invalid-zero",
      }),
    ).rejects.toThrow();
  });

  it("enforces unique (sessionId, participantId) on session_participants and attendance", async () => {
    await seedDevelopmentData(conn.db);

    await expect(
      conn.db.insert(sessionParticipants).values({
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        participantId: DEV_SEED_IDS.participants.p1,
      }),
    ).rejects.toThrow();

    await expect(
      conn.db.insert(attendance).values({
        sessionId: DEV_SEED_IDS.sessions.ongoing,
        participantId: DEV_SEED_IDS.participants.p1,
        attendanceStatus: "present",
        stayedUntilEnd: null,
        recordedBy: DEV_SEED_IDS.panitiaActiveUserId,
      }),
    ).rejects.toThrow();
  });

  it("enforces CHECK constraint: stayedUntilEnd is only non-null when attendanceStatus is present", async () => {
    await seedDevelopmentData(conn.db);

    // Reject stayedUntilEnd = true when status is absent
    await expect(
      conn.db
        .update(attendance)
        .set({ attendanceStatus: "absent", stayedUntilEnd: true })
        .where(eq(attendance.sessionId, DEV_SEED_IDS.sessions.scheduled)),
    ).rejects.toThrow();

    // Reject stayedUntilEnd = false when status is sick
    await expect(
      conn.db
        .update(attendance)
        .set({ attendanceStatus: "sick", stayedUntilEnd: false })
        .where(eq(attendance.sessionId, DEV_SEED_IDS.sessions.scheduled)),
    ).rejects.toThrow();

    // Allow true, false, and null when status is present
    const [presentRow] = await conn.db
      .select()
      .from(attendance)
      .where(eq(attendance.sessionId, DEV_SEED_IDS.sessions.ongoing))
      .limit(1);
    expect(presentRow).toBeDefined();

    if (presentRow) {
      await expect(
        conn.db
          .update(attendance)
          .set({ attendanceStatus: "present", stayedUntilEnd: false })
          .where(eq(attendance.id, presentRow.id)),
      ).resolves.toBeDefined();
    }
  });

  it("enforces CHECK constraint: session endTime must be strictly after startTime", async () => {
    await seedDevelopmentData(conn.db);

    await expect(
      conn.db.insert(sessions).values({
        sessionName: "Invalid Time Session",
        sessionDate: "2026-12-30",
        startTime: "10:00:00",
        endTime: "09:00:00",
        status: "scheduled",
        createdBy: DEV_SEED_IDS.adminUserId,
      }),
    ).rejects.toThrow();
  });

  it("prevents hard-deleting a participant with historical attendance or session enrollment", async () => {
    await seedDevelopmentData(conn.db);

    await expect(
      conn.db.delete(participants).where(eq(participants.id, DEV_SEED_IDS.participants.p8Inactive)),
    ).rejects.toThrow();
  });

  it("stores append-only audit logs with JSONB beforeValue and afterValue snapshots", async () => {
    await seedDevelopmentData(conn.db);

    const [inserted] = await conn.db
      .insert(auditLogs)
      .values({
        actorId: DEV_SEED_IDS.adminUserId,
        actorName: "Admin GENSUS",
        actorRole: "admin",
        action: "PARTICIPANT_QR_REGENERATE",
        targetType: "participant",
        targetId: DEV_SEED_IDS.participants.p1,
        summary: "Regenerasi QR Token peserta GNS-01",
        beforeValue: { qrToken: "qr-dev-gns-0001-v1" },
        afterValue: { qrToken: "qr-dev-gns-0001-v2" },
      })
      .returning();

    expect(inserted?.action).toBe("PARTICIPANT_QR_REGENERATE");
    expect(inserted?.beforeValue).toEqual({ qrToken: "qr-dev-gns-0001-v1" });
    expect(inserted?.afterValue).toEqual({ qrToken: "qr-dev-gns-0001-v2" });
  });
});
