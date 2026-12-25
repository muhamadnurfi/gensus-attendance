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
import { formatBatchLabel, formatParticipantId, normalizeParticipantId } from "../types";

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

describe("participants deep module", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("formats and normalizes Participant IDs across 1-digit, 2-digit, and 3+ digit sequences", () => {
    expect(formatParticipantId(1)).toBe("GNS-01");
    expect(formatParticipantId(9)).toBe("GNS-09");
    expect(formatParticipantId(10)).toBe("GNS-10");
    expect(formatParticipantId(99)).toBe("GNS-99");
    expect(formatParticipantId(100)).toBe("GNS-100");
    expect(formatParticipantId(101)).toBe("GNS-101");
    expect(formatParticipantId(1000)).toBe("GNS-1000");

    expect(normalizeParticipantId("gns-1")).toBe("GNS-01");
    expect(normalizeParticipantId("GNS-0009")).toBe("GNS-09");
    expect(normalizeParticipantId("gns-010")).toBe("GNS-10");
    expect(normalizeParticipantId("GNS-0100")).toBe("GNS-100");
    expect(normalizeParticipantId("gns-e2e-42")).toBe("GNS-E2E-42");
    expect(formatBatchLabel(1)).toBe("Batch 1");
    expect(formatBatchLabel(2)).toBe("Batch 2");
  });

  it("allows Admin to create, update, toggle status, regenerate QR token, and logs each action", async () => {
    const created = await createParticipant(conn.db, ADMIN, {
      fullName: "Zainab Azzahra",
      group: "Remaja",
      village: "Desa Timur",
    });

    expect(created.participantId).toBe("GNS-09");
    expect(created.batch).toBe(1);
    expect(created.qrToken.startsWith("gns_")).toBe(true);
    expect(created.status).toBe("active");

    // Next auto-generated ID crosses 1-digit -> 2-digit boundary cleanly
    const tenth = await createParticipant(conn.db, ADMIN, {
      fullName: "Nadia Kartika",
      batch: 2,
      group: "Remaja",
      village: "Desa Timur",
    });
    expect(tenth.participantId).toBe("GNS-10");
    expect(tenth.batch).toBe(2);

    const updated = await updateParticipant(conn.db, ADMIN, created.id, {
      participantId: created.participantId,
      fullName: "Zainab Azzahra Putri",
      batch: 2,
      group: "Muda-Mudi",
      village: "Desa Timur",
    });
    expect(updated.fullName).toBe("Zainab Azzahra Putri");
    expect(updated.batch).toBe(2);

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

  it("generates sequential 3-digit IDs (GNS-99 -> GNS-100 -> GNS-101) and sorts numerically", async () => {
    const p99 = await createParticipant(conn.db, ADMIN, {
      participantId: "GNS-99",
      fullName: "Peserta Sembilan Puluh Sembilan",
      group: "Remaja",
      village: "Desa Utara",
    });
    expect(p99.participantId).toBe("GNS-99");

    const p100 = await createParticipant(conn.db, ADMIN, {
      fullName: "Peserta Seratus",
      group: "Remaja",
      village: "Desa Utara",
    });
    expect(p100.participantId).toBe("GNS-100");

    const p101 = await createParticipant(conn.db, ADMIN, {
      fullName: "Peserta Seratus Satu",
      group: "Remaja",
      village: "Desa Utara",
    });
    expect(p101.participantId).toBe("GNS-101");

    const list = await listParticipants(conn.db, ADMIN, { page: 1, pageSize: 50 });
    const ids = list.items.map((item) => item.participantId);
    expect(ids.slice(-3)).toEqual(["GNS-99", "GNS-100", "GNS-101"]);
  });

  it("supports Batch filtering, preserves historical attendance on Batch update, and exposes sorted batch facets", async () => {
    // Existing seeded participants are all Batch 1
    const batch1Before = await listParticipants(conn.db, ADMIN, { batch: 1 });
    expect(batch1Before.total).toBe(8);
    expect(batch1Before.filterOptions.batches).toEqual([1]);

    // Add a Batch 2 participant
    await createParticipant(conn.db, ADMIN, {
      fullName: "Peserta Angkatan Dua",
      batch: 2,
      group: "Remaja",
      village: "Desa Utara",
    });

    const batch2 = await listParticipants(conn.db, ADMIN, { batch: 2 });
    expect(batch2.total).toBe(1);
    expect(batch2.items[0]?.batch).toBe(2);
    expect(batch2.filterOptions.batches).toEqual([1, 2]);

    // Updating Batch on an existing participant with attendance history does not alter history
    const detailBefore = await getParticipantDetail(conn.db, ADMIN, DEV_SEED_IDS.participants.p1);
    await updateParticipant(conn.db, ADMIN, DEV_SEED_IDS.participants.p1, {
      participantId: detailBefore.participant.participantId,
      fullName: detailBefore.participant.fullName,
      batch: 3,
      group: detailBefore.participant.group,
      village: detailBefore.participant.village,
    });
    const detailAfter = await getParticipantDetail(conn.db, ADMIN, DEV_SEED_IDS.participants.p1);
    expect(detailAfter.participant.batch).toBe(3);
    expect(detailAfter.summary).toEqual(detailBefore.summary);
    expect(detailAfter.history).toEqual(detailBefore.history);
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
        participantId: "GNS-01",
        fullName: "Duplicate",
        group: "Remaja",
        village: "Desa Utara",
      }),
    ).rejects.toThrow(DuplicateRecordError);

    // Legacy zero-padded input normalizes to GNS-01 and is also rejected as duplicate
    await expect(
      createParticipant(conn.db, ADMIN, {
        participantId: "GNS-0001",
        fullName: "Duplicate Normalized",
        group: "Remaja",
        village: "Desa Utara",
      }),
    ).rejects.toThrow(DuplicateRecordError);
  });

  it("allows optional null/empty group without breaking group filter facets", async () => {
    const withoutGroup = await createParticipant(conn.db, ADMIN, {
      fullName: "Peserta Tanpa Kelompok",
      group: "",
      village: "Jatirasa",
    });
    expect(withoutGroup.group).toBeNull();

    const list = await listParticipants(conn.db, ADMIN, { page: 1, pageSize: 50 });
    expect(list.filterOptions.groups.every((g) => g.length > 0)).toBe(true);
    expect(list.items.find((p) => p.id === withoutGroup.id)?.group).toBeNull();
  });
});
