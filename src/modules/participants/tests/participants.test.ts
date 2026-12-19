import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditLogs } from "@/lib/db/schema";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { DuplicateRecordError, ForbiddenError, ValidationError } from "@/lib/errors";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import {
  createParticipant,
  deleteParticipant,
  getParticipantDetail,
  listParticipants,
  regenerateParticipantQrToken,
  setParticipantStatus,
  updateParticipant,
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

describe("participants deep module", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("allows Admin to create, update, toggle status, regenerate QR token, and logs each action", async () => {
    const created = await createParticipant(conn.db, ADMIN, {
      fullName: "Zainab Azzahra",
      group: "Remaja",
      village: "Desa Timur",
    });

    expect(created.participantId).toBe("GNS-0009");
    expect(created.qrToken.startsWith("gns_")).toBe(true);
    expect(created.status).toBe("active");

    const updated = await updateParticipant(conn.db, ADMIN, created.id, {
      participantId: created.participantId,
      fullName: "Zainab Azzahra Putri",
      group: "Muda-Mudi",
      village: "Desa Timur",
    });
    expect(updated.fullName).toBe("Zainab Azzahra Putri");

    const deactivated = await setParticipantStatus(conn.db, ADMIN, created.id, "inactive");
    expect(deactivated.status).toBe("inactive");

    const regenerated = await regenerateParticipantQrToken(conn.db, ADMIN, created.id);
    expect(regenerated.qrToken).not.toBe(created.qrToken);

    const logs = await conn.db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(eq(auditLogs.targetId, created.id));
    expect(logs.map((l) => l.action)).toEqual([
      "PARTICIPANT_CREATE",
      "PARTICIPANT_UPDATE",
      "PARTICIPANT_DEACTIVATE",
      "PARTICIPANT_QR_REGENERATE",
    ]);
  });

  it("forbids Panitia from mutating Participants while allowing read/search/detail", async () => {
    const list = await listParticipants(conn.db, PANITIA, {
      group: "Remaja",
      status: "active",
    });
    expect(list.items.length).toBe(2);

    const detail = await getParticipantDetail(conn.db, PANITIA, DEV_SEED_IDS.participants.p1);
    expect(detail.summary.completedSessions).toBe(1);
    expect(detail.summary.attendanceRate).toBe(100);

    await expect(
      createParticipant(conn.db, PANITIA, {
        fullName: "Unauthorized",
        group: "Remaja",
        village: "Desa Utara",
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      regenerateParticipantQrToken(conn.db, PANITIA, DEV_SEED_IDS.participants.p1),
    ).rejects.toThrow(ForbiddenError);
  });

  it("prevents deleting a Participant with session history and rejects duplicate IDs", async () => {
    await expect(
      deleteParticipant(conn.db, ADMIN, DEV_SEED_IDS.participants.p8Inactive),
    ).rejects.toThrow(ValidationError);

    await expect(
      createParticipant(conn.db, ADMIN, {
        participantId: "GNS-0001",
        fullName: "Duplicate",
        group: "Remaja",
        village: "Desa Utara",
      }),
    ).rejects.toThrow(DuplicateRecordError);
  });
});
