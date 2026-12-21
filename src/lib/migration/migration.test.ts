import path from "node:path";
import { count, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  attendance,
  auditLogs,
  authAccounts,
  authUsers,
  migrationRecords,
  migrationRuns,
  participants,
  sessionParticipants,
  sessions,
} from "@/lib/db/schema";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { formatGroupDisplay, formatSessionTimeRange } from "@/lib/format-date";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import { getParticipantDetail, listParticipants } from "@/modules/participants/server";
import { getAdminDashboard, getMonthlyRecap, getSessionHistory } from "@/modules/reports/server";
import { getSessionDetail, listSessions } from "@/modules/sessions/server";
import { cleanupDevDomainData, executeHistoricalMigration } from "./executor";
import { parseCsvText, type RawCsvSource, readSourceCsv } from "./parser";
import { buildHistoricalMigrationPlan } from "./transformer";

const ADMIN: AuthenticatedActor = {
  id: DEV_SEED_IDS.adminUserId,
  fullName: "Admin GENSUS",
  email: "admin@gensus.local",
  username: "admin",
  role: "admin",
  accountStatus: "active",
};

const DEV_ENV = {
  appEnv: "development" as const,
  databaseUrl: "postgresql://user:pass@ep-dev.aws.neon.tech/gensus_dev",
};

const MASTER_CSV_PATH = path.join(process.cwd(), "data", "migration", "Master_Peserta.csv");
const ATTENDANCE_CSV_PATH = path.join(process.cwd(), "data", "migration", "Absensi_Realtime.csv");

function makeInlineCsv(name: string, text: string): RawCsvSource {
  const parsed = parseCsvText(text);
  return {
    path: name,
    bytes: Buffer.byteLength(text, "utf8"),
    sha256: "test-sha256",
    header: parsed[0] ?? [],
    rows: parsed.slice(1).filter((r) => !(r.length === 1 && (r[0] ?? "").trim() === "")),
  };
}

describe("null-safe display formatters", () => {
  it("formats nullable session time ranges and nullable groups safely", () => {
    expect(formatSessionTimeRange("19:00:00", "21:30:00")).toBe("19:00–21:30 WIB");
    expect(formatSessionTimeRange("19:00:00", "21:30:00", { includeZone: false })).toBe(
      "19:00–21:30",
    );
    expect(formatSessionTimeRange(null, null)).toBe("Waktu tidak tercatat");
    expect(formatGroupDisplay("Agung Barokah")).toBe("Agung Barokah");
    expect(formatGroupDisplay(null)).toBe("—");
    expect(formatGroupDisplay("   ")).toBe("—");
  });
});

describe("historical migration parser & transformer (real CSV validation)", () => {
  it("validates Master_Peserta.csv and Absensi_Realtime.csv with 0 blocking errors and exact reconciled totals", () => {
    const master = readSourceCsv(MASTER_CSV_PATH);
    const attendanceSource = readSourceCsv(ATTENDANCE_CSV_PATH);
    const plan = buildHistoricalMigrationPlan(master, attendanceSource);

    expect(plan.blockingErrors).toEqual([]);
    expect(plan.summary).toEqual({
      masterParticipantsCount: 34,
      activeParticipantsCount: 34,
      inactiveParticipantsCount: 0,
      blankGroupParticipantsCount: 2,
      sourceScanRowsCount: 852,
      usedScanRowsCount: 850,
      ignoredScanRowsCount: 2,
      sessionsCount: 16,
      validatedAttendanceCount: 476,
      noRecordCellsCount: 68,
      presentCount: 412,
      presentTrueCount: 361,
      presentFalseCount: 14,
      presentNullCount: 37,
      excusedCount: 42,
      sickCount: 13,
      absentCount: 9,
      approvedExceptionsApplied: 15,
      blockingErrorsCount: 0,
    });

    // Verify blank groups preserved as null (GNS-30 Salma & GNS-31 Salwa)
    const gns30 = plan.participants.find((p) => p.participantId === "GNS-30");
    const gns31 = plan.participants.find((p) => p.participantId === "GNS-31");
    expect(gns30?.group).toBeNull();
    expect(gns31?.group).toBeNull();

    // Verify all 7 approved exception decisions
    const findRec = (legacyId: string, sessionDate: string) =>
      plan.attendanceRecords.find(
        (r) => r.legacyParticipantId === legacyId && r.sessionSourceKey === sessionDate,
      );

    expect(findRec("GNS16", "2026-08-22")).toMatchObject({
      attendanceStatus: "present",
      stayedUntilEnd: true,
    });
    expect(findRec("GNS14", "2026-11-21")).toMatchObject({
      attendanceStatus: "present",
      stayedUntilEnd: true,
    });
    expect(findRec("GNS24", "2026-08-22")).toMatchObject({
      attendanceStatus: "present",
      stayedUntilEnd: true,
    });
    expect(findRec("GNS06", "2026-08-22")).toMatchObject({
      attendanceStatus: "excused",
      stayedUntilEnd: null,
    });
    expect(findRec("GNS28", "2026-09-12")).toMatchObject({
      attendanceStatus: "present",
      stayedUntilEnd: false,
    });
    expect(findRec("GNS12", "2026-08-15")).toMatchObject({
      attendanceStatus: "present",
      stayedUntilEnd: true,
    });
    expect(findRec("GNS03", "2026-07-11")).toMatchObject({
      attendanceStatus: "absent",
      stayedUntilEnd: null,
    });
    expect(plan.ignoredScans.map((s) => s.scanId).sort()).toEqual(["023b199b", "68cb905e"]);
  });

  it("rejects year-1900 test dates, missing participant_id column, and unknown participant IDs", () => {
    const badMaster = makeInlineCsv(
      "bad-master.csv",
      "ID_Peserta,Nama Lengkap,Kelompok,Desa,Batch,Status\nGNS01,Putri,2,Desa A,Batch 1,Aktif",
    );
    const year1900Attendance = makeInlineCsv(
      "bad-att.csv",
      [
        "ID_Scan,ID_Peserta,Nama_Murid,Desa,Waktu_Masuk,Status_Kehadiran,Tanggal,Tipe_Absen",
        "scan1900,GNS01,Putri,Desa A,20/09/1900 13.00.00,🟢 TEPAT WAKTU,20/09/1900,Datang",
      ].join("\n"),
    );

    const plan = buildHistoricalMigrationPlan(badMaster, year1900Attendance);
    expect(plan.blockingErrors.some((e) => e.includes("Header Master_Peserta.csv"))).toBe(true);
    expect(plan.blockingErrors.some((e) => e.includes("tahun 1900"))).toBe(true);
  });
});

describe("historical migration executor — DEV cleanup, idempotent import, and UI query compatibility", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("blocks DEV cleanup on production env/URL, runs dry-run safely, and preserves auth_users on apply", async () => {
    // Hard guard against production
    await expect(
      cleanupDevDomainData(
        conn.db,
        { appEnv: "production", databaseUrl: "postgresql://u:p@host/gensus_dev" },
        { apply: false },
      ),
    ).rejects.toThrow();

    await expect(
      cleanupDevDomainData(
        conn.db,
        { appEnv: "development", databaseUrl: "postgresql://u:p@host/gensus-prod" },
        { apply: false },
      ),
    ).rejects.toThrow();

    // Dry-run does NOT delete anything
    const dryRun = await cleanupDevDomainData(conn.db, DEV_ENV, { apply: false });
    expect(dryRun.mode).toBe("dry-run");
    expect(dryRun.preview.willDelete.participants).toBe(8);
    expect(dryRun.preview.willPreserve.authUsers).toBe(3);

    const [afterDryRun] = await conn.db.select({ value: count() }).from(participants);
    expect(afterDryRun?.value).toBe(8);

    // Apply deletes domain dummy data in FK-safe order while preserving auth_users, auth_accounts, and audit_logs
    const applied = await cleanupDevDomainData(conn.db, DEV_ENV, { apply: true });
    expect(applied.mode).toBe("applied");

    const [[pCount], [sCount], [spCount], [aCount], [uCount], [accCount], [logCount]] =
      await Promise.all([
        conn.db.select({ value: count() }).from(participants),
        conn.db.select({ value: count() }).from(sessions),
        conn.db.select({ value: count() }).from(sessionParticipants),
        conn.db.select({ value: count() }).from(attendance),
        conn.db.select({ value: count() }).from(authUsers),
        conn.db.select({ value: count() }).from(authAccounts),
        conn.db.select({ value: count() }).from(auditLogs),
      ]);

    expect(pCount?.value).toBe(0);
    expect(sCount?.value).toBe(0);
    expect(spCount?.value).toBe(0);
    expect(aCount?.value).toBe(0);
    expect(uCount?.value).toBe(3);
    expect(accCount?.value).toBe(3);
    expect(logCount?.value).toBeGreaterThanOrEqual(3); // 2 seeded + 1 cleanup audit entry
  });

  it("executes validate (0 writes), idempotent import of 34 participants & 16 sessions, and works seamlessly with all app queries", async () => {
    const plan = buildHistoricalMigrationPlan(
      readSourceCsv(MASTER_CSV_PATH),
      readSourceCsv(ATTENDANCE_CSV_PATH),
    );

    // 1. Default validate mode performs 0 DB writes
    const validated = await executeHistoricalMigration(conn.db, DEV_ENV, plan);
    expect(validated.mode).toBe("validate");
    expect(validated.runId).toBeNull();
    const [runsAfterValidate] = await conn.db.select({ value: count() }).from(migrationRuns);
    expect(runsAfterValidate?.value).toBe(0);

    // 2. Clean dummy DEV domain rows first (simulating approved DEV cutover)
    await cleanupDevDomainData(conn.db, DEV_ENV, { apply: true });

    // 3. First explicit import inserts everything cleanly
    const firstImport = await executeHistoricalMigration(conn.db, DEV_ENV, plan, {
      mode: "import",
    });
    expect(firstImport.mode).toBe("import");
    expect(firstImport.runId).toBeTruthy();
    expect(firstImport.inserted).toEqual({
      participants: 34,
      sessions: 16,
      sessionParticipants: 476,
      attendance: 476,
      scanSourceRecords: 850,
      ignoredScanRecords: 2,
    });

    // Save QR token of GNS-01 before re-running import to verify idempotency preserves QR tokens
    const [gns01Before] = await conn.db
      .select({ id: participants.id, qrToken: participants.qrToken })
      .from(participants)
      .where(eq(participants.participantId, "GNS-01"))
      .limit(1);
    expect(gns01Before?.qrToken.startsWith("gns_")).toBe(true);

    // 4. Second explicit import MUST be 100% idempotent (0 inserted, all skipped)
    const secondImport = await executeHistoricalMigration(conn.db, DEV_ENV, plan, {
      mode: "import",
    });
    expect(secondImport.inserted).toEqual({
      participants: 0,
      sessions: 0,
      sessionParticipants: 0,
      attendance: 0,
      scanSourceRecords: 0,
      ignoredScanRecords: 0,
    });
    expect(secondImport.skipped).toEqual({
      participants: 34,
      sessions: 16,
      attendance: 476,
      scanSourceRecords: 852,
    });

    const [gns01After] = await conn.db
      .select({ qrToken: participants.qrToken })
      .from(participants)
      .where(eq(participants.participantId, "GNS-01"))
      .limit(1);
    expect(gns01After?.qrToken).toBe(gns01Before?.qrToken);

    // Verify total migration_records: 34 participants + 16 sessions + 476 attendance + 852 scans = 1378
    const [migRecCount] = await conn.db.select({ value: count() }).from(migrationRecords);
    expect(migRecCount?.value).toBe(34 + 16 + 476 + 852);

    // 5. Verify existing app read/report queries work cleanly with nullable group & nullable session times
    const pList = await listParticipants(conn.db, ADMIN, { page: 1, pageSize: 50 });
    expect(pList.total).toBe(34);
    expect(pList.filterOptions.groups.every((g) => typeof g === "string" && g.length > 0)).toBe(
      true,
    );

    const gns30Row = pList.items.find((p) => p.participantId === "GNS-30");
    expect(gns30Row?.group).toBeNull();
    if (gns30Row) {
      const detail = await getParticipantDetail(conn.db, ADMIN, gns30Row.id);
      expect(detail.participant.group).toBeNull();
      expect(detail.history.length).toBeGreaterThan(0);
      expect(detail.history[0]?.startTime).toBeNull();
    }

    const sList = await listSessions(conn.db, ADMIN, { page: 1, pageSize: 50 });
    expect(sList.total).toBe(16);
    expect(sList.items.every((s) => s.startTime === null && s.endTime === null)).toBe(true);

    const firstSession = sList.items[0];
    if (firstSession) {
      const sDetail = await getSessionDetail(conn.db, ADMIN, firstSession.id);
      expect(sDetail.session.startTime).toBeNull();
      expect(sDetail.participants.length).toBeGreaterThan(0);
    }

    const history = await getSessionHistory(conn.db, ADMIN, { page: 1, pageSize: 50 });
    expect(history.total).toBe(16);

    const decRecap = await getMonthlyRecap(conn.db, ADMIN, { month: 12, year: 2026 });
    expect(decRecap.sessions.length).toBe(2); // 12 Des & 19 Des 2026
    expect(decRecap.rows.length).toBe(34);

    const dashboard = await getAdminDashboard(conn.db, ADMIN);
    expect(dashboard.totals.participants).toBe(34);
    expect(dashboard.totals.sessions).toBe(16);
  });
});
