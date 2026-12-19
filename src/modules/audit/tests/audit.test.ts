import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditLogs } from "@/lib/db/schema";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { ForbiddenError } from "@/lib/errors";
import * as auditServerModule from "../server";
import { listAuditLogs, recordAuditLog } from "../server";

describe("audit deep module", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("exposes strictly append-only write and read APIs (no edit or delete exports)", () => {
    expect(Object.keys(auditServerModule).sort()).toEqual(["listAuditLogs", "recordAuditLog"]);
  });

  it("records append-only audit logs and allows Admin to filter by action, role, date, search, and pagination", async () => {
    await recordAuditLog(conn.db, {
      actorId: DEV_SEED_IDS.adminUserId,
      actorName: "Admin GENSUS",
      actorRole: "admin",
      action: "LOGIN_SUCCESS",
      targetType: "auth",
      targetId: DEV_SEED_IDS.adminUserId,
      summary: "Admin masuk ke aplikasi",
      afterValue: { method: "username" },
    });

    await recordAuditLog(conn.db, {
      actorId: DEV_SEED_IDS.panitiaActiveUserId,
      actorName: "Panitia Aktif",
      actorRole: "panitia",
      action: "ATTENDANCE_STAYED",
      targetType: "attendance",
      targetId: DEV_SEED_IDS.participants.p1,
      summary: "Konfirmasi peserta mengikuti pengajian sampai akhir",
      beforeValue: { stayedUntilEnd: null },
      afterValue: { stayedUntilEnd: true },
    });

    // Insert an older log on a different Jakarta calendar date to verify dateFrom/dateTo filtering
    await conn.db.insert(auditLogs).values({
      timestamp: new Date("2026-11-15T10:00:00+07:00"),
      actorId: DEV_SEED_IDS.adminUserId,
      actorName: "Admin GENSUS",
      actorRole: "admin",
      action: "PARTICIPANT_QR_REGENERATE",
      targetType: "participant",
      targetId: "GNS-0001",
      summary: "Regenerasi QR Token peserta",
      beforeValue: { qrToken: "old-token" },
      afterValue: { qrToken: "new-token" },
    });

    // 1. Filter by action + search
    const loginResult = await listAuditLogs(
      conn.db,
      { id: DEV_SEED_IDS.adminUserId, role: "admin" },
      { action: "LOGIN_SUCCESS", search: "Admin masuk" },
    );
    expect(loginResult.total).toBe(1);
    expect(loginResult.items[0]?.action).toBe("LOGIN_SUCCESS");
    expect(loginResult.items[0]?.afterValue).toEqual({ method: "username" });

    // 2. Filter by actorRole = panitia
    const panitiaLogs = await listAuditLogs(
      conn.db,
      { id: DEV_SEED_IDS.adminUserId, role: "admin" },
      { actorRole: "panitia" },
    );
    expect(panitiaLogs.total).toBeGreaterThanOrEqual(1);
    expect(panitiaLogs.items.every((item) => item.actorRole === "panitia")).toBe(true);
    expect(panitiaLogs.items.some((item) => item.action === "ATTENDANCE_STAYED")).toBe(true);

    // 3. Filter by Jakarta date range (2026-11-15)
    const novLogs = await listAuditLogs(
      conn.db,
      { id: DEV_SEED_IDS.adminUserId, role: "admin" },
      { dateFrom: "2026-11-15", dateTo: "2026-11-15" },
    );
    expect(novLogs.total).toBe(1);
    expect(novLogs.items[0]?.action).toBe("PARTICIPANT_QR_REGENERATE");
    expect(novLogs.items[0]?.beforeValue).toEqual({ qrToken: "old-token" });
    expect(novLogs.items[0]?.afterValue).toEqual({ qrToken: "new-token" });

    // 4. Search by action code (case-insensitive)
    const actionSearch = await listAuditLogs(
      conn.db,
      { id: DEV_SEED_IDS.adminUserId, role: "admin" },
      { search: "qr_regenerate" },
    );
    expect(actionSearch.total).toBe(1);
    expect(actionSearch.items[0]?.targetId).toBe("GNS-0001");

    // 5. Pagination
    const page1 = await listAuditLogs(
      conn.db,
      { id: DEV_SEED_IDS.adminUserId, role: "admin" },
      { page: 1, pageSize: 2 },
    );
    const page2 = await listAuditLogs(
      conn.db,
      { id: DEV_SEED_IDS.adminUserId, role: "admin" },
      { page: 2, pageSize: 2 },
    );
    expect(page1.items.length).toBe(2);
    expect(page1.total).toBeGreaterThanOrEqual(3);
    expect(page2.items.length).toBeGreaterThanOrEqual(1);
    expect(page1.items[0]?.id).not.toBe(page2.items[0]?.id);
  });

  it("blocks Panitia from viewing Audit Logs", async () => {
    await expect(
      listAuditLogs(conn.db, { id: DEV_SEED_IDS.panitiaActiveUserId, role: "panitia" }),
    ).rejects.toThrow(ForbiddenError);
  });
});
