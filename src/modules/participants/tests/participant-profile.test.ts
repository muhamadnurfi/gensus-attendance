import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { attendance, sessionParticipants, sessions } from "@/lib/db/schema";
import { DEV_SEED_IDS, seedDevelopmentData } from "@/lib/db/seed";
import { createTestDb, type TestDatabaseConnection } from "@/lib/db/test-db";
import { NotFoundError } from "@/lib/errors";
import {
  buildParticipantProfileCsv,
  buildParticipantProfileFileSlug,
  buildParticipantProfileFilterLabel,
  buildParticipantProfileFlatRows,
} from "@/lib/export/participant-profile-export";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import {
  filterParticipantHistoryRows,
  formatAttendanceRate,
  formatClosingRollCallLabel,
} from "@/modules/reports/metrics";
import {
  createParticipant,
  getParticipantDetail,
  getParticipantProfilePageData,
  resolveDefaultParticipantId,
  setParticipantStatus,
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

describe("Stage 11 — Participant Profile & Attendance History", () => {
  let conn: TestDatabaseConnection;

  beforeEach(async () => {
    conn = await createTestDb();
    await seedDevelopmentData(conn.db);
  });

  afterEach(async () => {
    await conn.close();
  });

  it("includes ONLY completed sessions, computes all 9 KPIs, and treats missing attendance as Absent without fake rows", async () => {
    const participant = await createParticipant(conn.db, ADMIN, {
      fullName: "Peserta Profil Lengkap",
      batch: 2,
      group: "Remaja",
      village: "Jatirasa",
    });

    // Helper to create a session and enroll our participant
    async function addSession(params: {
      name: string;
      date: string;
      status: "scheduled" | "ongoing" | "completed" | "cancelled";
      attendanceStatus?: "present" | "excused" | "sick" | "absent";
      stayedUntilEnd?: boolean | null;
    }) {
      const [createdSession] = await conn.db
        .insert(sessions)
        .values({
          sessionName: params.name,
          sessionDate: params.date,
          startTime: "19:00",
          endTime: "21:00",
          status: params.status,
          createdBy: ADMIN.id,
        })
        .returning();

      if (!createdSession) throw new Error("Failed to insert test session");

      await conn.db.insert(sessionParticipants).values({
        sessionId: createdSession.id,
        participantId: participant.id,
      });

      if (params.attendanceStatus) {
        await conn.db.insert(attendance).values({
          sessionId: createdSession.id,
          participantId: participant.id,
          attendanceStatus: params.attendanceStatus,
          stayedUntilEnd:
            params.attendanceStatus === "present" ? (params.stayedUntilEnd ?? null) : null,
          recordedBy: ADMIN.id,
        });
      }

      return createdSession;
    }

    // 7 Completed sessions covering every Attendance Status + Closing Roll Call outcome + missing row
    await addSession({
      name: "Kajian 01 — Stayed",
      date: "2026-07-11",
      status: "completed",
      attendanceStatus: "present",
      stayedUntilEnd: true,
    });
    await addSession({
      name: "Kajian 02 — Left Early",
      date: "2026-07-18",
      status: "completed",
      attendanceStatus: "present",
      stayedUntilEnd: false,
    });
    await addSession({
      name: "Kajian 03 — Unconfirmed",
      date: "2026-08-01",
      status: "completed",
      attendanceStatus: "present",
      stayedUntilEnd: null,
    });
    await addSession({
      name: "Kajian 04 — Izin",
      date: "2026-08-15",
      status: "completed",
      attendanceStatus: "excused",
    });
    await addSession({
      name: "Kajian 05 — Sakit",
      date: "2026-09-05",
      status: "completed",
      attendanceStatus: "sick",
    });
    await addSession({
      name: "Kajian 06 — Absent Explicit",
      date: "2026-09-12",
      status: "completed",
      attendanceStatus: "absent",
    });
    const missingRecordSession = await addSession({
      name: "Kajian 07 — Virtual Absent",
      date: "2026-10-03",
      status: "completed",
      // Intentionally NO attendance row inserted!
    });

    // Non-completed sessions MUST be excluded from history & stats
    await addSession({
      name: "Kajian Scheduled — Excluded",
      date: "2026-11-01",
      status: "scheduled",
      attendanceStatus: "present",
      stayedUntilEnd: true,
    });
    await addSession({
      name: "Kajian Ongoing — Excluded",
      date: "2026-11-08",
      status: "ongoing",
      attendanceStatus: "present",
      stayedUntilEnd: true,
    });
    await addSession({
      name: "Kajian Cancelled — Excluded",
      date: "2026-11-15",
      status: "cancelled",
      attendanceStatus: "present",
      stayedUntilEnd: true,
    });

    const detail = await getParticipantDetail(conn.db, ADMIN, participant.id);

    // Only the 7 completed sessions appear, ordered newest first
    expect(detail.history.length).toBe(7);
    expect(detail.history.every((h) => h.sessionStatus === "completed")).toBe(true);
    expect(detail.history[0]?.sessionId).toBe(missingRecordSession.id);
    expect(detail.history[0]?.attendanceStatus).toBe("absent");
    expect(detail.history[0]?.stayedUntilEnd).toBeNull();
    expect(detail.history[0]?.recordedAt).toBeNull();

    // All 9 metrics verified (3 Present / 7 Completed = 42.9%)
    expect(detail.summary).toEqual({
      totalSessions: 7,
      completedSessions: 7,
      present: 3,
      excused: 1,
      sick: 1,
      absent: 2,
      stayedUntilEnd: 1,
      leftEarly: 1,
      unconfirmed: 1,
      attendanceRate: 42.9,
    });

    // Confirm NO fake attendance row was created for missingRecordSession
    const attendanceRows = await conn.db
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.sessionId, missingRecordSession.id),
          eq(attendance.participantId, participant.id),
        ),
      );
    expect(attendanceRows.length).toBe(0);

    // Date range scopes 9 KPIs; Status/Search narrows table rows WITHOUT distorting period KPIs
    const julyAugust = filterParticipantHistoryRows(detail.history, {
      dateFrom: "2026-07-01",
      dateTo: "2026-08-31",
      attendanceStatus: "present",
    });
    expect(julyAugust.periodRows.length).toBe(4); // Kajian 01..04
    expect(julyAugust.filteredRows.length).toBe(3); // Kajian 01..03 (present only)
    expect(julyAugust.summary).toEqual({
      totalSessions: 4,
      present: 3,
      excused: 1,
      sick: 0,
      absent: 0,
      stayedUntilEnd: 1,
      leftEarly: 1,
      unconfirmed: 1,
      attendanceRate: 75,
    });

    // Search matches both session name and dd-mm-yyyy date
    const byDateSearch = filterParticipantHistoryRows(detail.history, { search: "03-10-2026" });
    expect(byDateSearch.filteredRows.length).toBe(1);
    expect(byDateSearch.filteredRows[0]?.sessionName).toBe("Kajian 07 — Virtual Absent");

    // Verify standardized Pre-Stage 10 Closing Roll Call labels & CSV export builder
    expect(formatClosingRollCallLabel("present", true)).toBe("Sampai Selesai");
    expect(formatClosingRollCallLabel("present", false)).toBe("Pulang Awal");
    expect(formatClosingRollCallLabel("present", null)).toBe("Belum Dikonfirmasi");
    expect(formatClosingRollCallLabel("absent", null)).toBe("—");

    const flatRows = buildParticipantProfileFlatRows(detail.history);
    expect(flatRows[0]).toEqual({
      date: "03-10-2026",
      sessionName: "Kajian 07 — Virtual Absent",
      attendanceStatus: "Absent",
      closingRollCallStatus: "—",
    });
    expect(flatRows[6]).toEqual({
      date: "11-07-2026",
      sessionName: "Kajian 01 — Stayed",
      attendanceStatus: "Present",
      closingRollCallStatus: "Sampai Selesai",
    });

    const exportFilters = {
      dateFrom: "2026-07-01",
      dateTo: "2026-08-31",
      attendanceStatus: "present" as const,
    };
    const csv = buildParticipantProfileCsv({
      participant: detail.participant,
      summary: julyAugust.summary,
      rows: julyAugust.filteredRows,
      filters: exportFilters,
    });
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Participant ID");
    expect(csv).toContain(detail.participant.participantId);
    expect(csv).toContain("Batch 2");
    expect(csv).toContain("75%");
    expect(csv).toContain("Sampai Selesai");
    expect(csv).toContain("Pulang Awal");
    expect(csv).toContain("Belum Dikonfirmasi");
    expect(csv).not.toContain("Kajian 04 — Izin");
    expect(buildParticipantProfileFilterLabel(exportFilters)).toContain(
      "Periode: 01-07-2026 s/d 31-08-2026",
    );
    expect(buildParticipantProfileFileSlug(detail.participant, exportFilters)).toContain(
      "2026-07-01-sd-2026-08-31",
    );
  });

  it("handles 0 completed sessions as N/A, preserves inactive participant history, and enforces RBAC & clean NotFound", async () => {
    const brandNew = await createParticipant(conn.db, ADMIN, {
      fullName: "Peserta Baru Tanpa Sesi",
      group: null,
      village: "Desa Timur",
    });

    // Both Admin and Panitia can read profile page data
    const pageData = await getParticipantProfilePageData(conn.db, PANITIA, brandNew.id);
    expect(pageData.detail.summary).toEqual({
      totalSessions: 0,
      completedSessions: 0,
      present: 0,
      excused: 0,
      sick: 0,
      absent: 0,
      stayedUntilEnd: 0,
      leftEarly: 0,
      unconfirmed: 0,
      attendanceRate: null,
    });
    expect(formatAttendanceRate(pageData.detail.summary.attendanceRate)).toBe("N/A");
    expect(pageData.switcherOptions.length).toBeGreaterThanOrEqual(9);

    // Inactive participant retains historical completed sessions
    await setParticipantStatus(conn.db, ADMIN, DEV_SEED_IDS.participants.p1, "inactive");
    const inactiveDetail = await getParticipantDetail(
      conn.db,
      PANITIA,
      DEV_SEED_IDS.participants.p1,
    );
    expect(inactiveDetail.participant.status).toBe("inactive");
    expect(inactiveDetail.summary.totalSessions).toBe(1);
    expect(inactiveDetail.history.length).toBe(1);

    // Default participant resolver prefers active participant in canonical ID order
    const defaultId = await resolveDefaultParticipantId(conn.db, PANITIA);
    expect(defaultId).toBe(DEV_SEED_IDS.participants.p2);

    // Malformed UUID & missing UUID both fail cleanly with NotFoundError (no raw Postgres 22P02 error)
    await expect(getParticipantDetail(conn.db, ADMIN, "not-a-uuid")).rejects.toThrow(NotFoundError);
    await expect(
      getParticipantDetail(conn.db, ADMIN, "00000000-0000-4000-8000-000000009999"),
    ).rejects.toThrow(NotFoundError);
  });
});
