import { count } from "drizzle-orm";
import { hashPassword } from "../../../modules/auth-access/server";
import type { Database } from "../index";
import {
  attendance,
  auditLogs,
  authAccounts,
  authUsers,
  participants,
  sessionParticipants,
  sessions,
} from "../schema";

export const DEV_SEED_CREDENTIALS = {
  admin: {
    email: "admin@gensus.local",
    username: "admin",
    password: "Admin1234!",
  },
  panitiaActive: {
    email: "panitia1@gensus.local",
    username: "panitia1",
    password: "Panitia1234!",
  },
  panitiaInactive: {
    email: "panitia2@gensus.local",
    username: "panitia2",
    password: "Panitia1234!",
  },
} as const;

export const DEV_SEED_IDS = {
  adminUserId: "00000000-0000-4000-8000-000000000001",
  panitiaActiveUserId: "00000000-0000-4000-8000-000000000002",
  panitiaInactiveUserId: "00000000-0000-4000-8000-000000000003",
  participants: {
    p1: "10000000-0000-4000-8000-000000000001",
    p2: "10000000-0000-4000-8000-000000000002",
    p3: "10000000-0000-4000-8000-000000000003",
    p4: "10000000-0000-4000-8000-000000000004",
    p5: "10000000-0000-4000-8000-000000000005",
    p6: "10000000-0000-4000-8000-000000000006",
    p7: "10000000-0000-4000-8000-000000000007",
    p8Inactive: "10000000-0000-4000-8000-000000000008",
  },
  sessions: {
    completed: "20000000-0000-4000-8000-000000000001",
    ongoing: "20000000-0000-4000-8000-000000000002",
    scheduled: "20000000-0000-4000-8000-000000000003",
  },
} as const;

export interface SeedSummary {
  users: number;
  participants: number;
  sessions: number;
  sessionParticipants: number;
  attendance: number;
  auditLogs: number;
}

/**
 * Idempotent development/demo dummy data seeder.
 * Caller MUST verify `assertNotProduction(env)` before invoking against any real database.
 */
export async function seedDevelopmentData(db: Database): Promise<SeedSummary> {
  const [adminPasswordHash, panitiaPasswordHash] = await Promise.all([
    hashPassword(DEV_SEED_CREDENTIALS.admin.password),
    hashPassword(DEV_SEED_CREDENTIALS.panitiaActive.password),
  ]);

  await db.transaction(async (tx) => {
    await tx
      .insert(authUsers)
      .values([
        {
          id: DEV_SEED_IDS.adminUserId,
          name: "Admin GENSUS",
          email: DEV_SEED_CREDENTIALS.admin.email,
          emailVerified: true,
          username: DEV_SEED_CREDENTIALS.admin.username,
          displayUsername: DEV_SEED_CREDENTIALS.admin.username,
          role: "admin",
          accountStatus: "active",
          banned: false,
        },
        {
          id: DEV_SEED_IDS.panitiaActiveUserId,
          name: "Panitia Lapangan 1",
          email: DEV_SEED_CREDENTIALS.panitiaActive.email,
          emailVerified: true,
          username: DEV_SEED_CREDENTIALS.panitiaActive.username,
          displayUsername: DEV_SEED_CREDENTIALS.panitiaActive.username,
          role: "panitia",
          accountStatus: "active",
          banned: false,
        },
        {
          id: DEV_SEED_IDS.panitiaInactiveUserId,
          name: "Panitia Nonaktif",
          email: DEV_SEED_CREDENTIALS.panitiaInactive.email,
          emailVerified: true,
          username: DEV_SEED_CREDENTIALS.panitiaInactive.username,
          displayUsername: DEV_SEED_CREDENTIALS.panitiaInactive.username,
          role: "panitia",
          accountStatus: "inactive",
          banned: true,
          banReason: "Account deactivated",
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(authAccounts)
      .values([
        {
          id: "00000000-0000-4000-8000-000000000101",
          accountId: DEV_SEED_IDS.adminUserId,
          providerId: "credential",
          userId: DEV_SEED_IDS.adminUserId,
          password: adminPasswordHash,
        },
        {
          id: "00000000-0000-4000-8000-000000000102",
          accountId: DEV_SEED_IDS.panitiaActiveUserId,
          providerId: "credential",
          userId: DEV_SEED_IDS.panitiaActiveUserId,
          password: panitiaPasswordHash,
        },
        {
          id: "00000000-0000-4000-8000-000000000103",
          accountId: DEV_SEED_IDS.panitiaInactiveUserId,
          providerId: "credential",
          userId: DEV_SEED_IDS.panitiaInactiveUserId,
          password: panitiaPasswordHash,
        },
      ])
      .onConflictDoNothing();

    const activeParticipantIds = [
      DEV_SEED_IDS.participants.p1,
      DEV_SEED_IDS.participants.p2,
      DEV_SEED_IDS.participants.p3,
      DEV_SEED_IDS.participants.p4,
      DEV_SEED_IDS.participants.p5,
      DEV_SEED_IDS.participants.p6,
      DEV_SEED_IDS.participants.p7,
    ];

    await tx
      .insert(participants)
      .values([
        {
          id: DEV_SEED_IDS.participants.p1,
          participantId: "GNS-01",
          fullName: "Ahmad Fauzan",
          batch: 1,
          group: "Remaja",
          village: "Desa Utara",
          qrToken: "qr-dev-gns-0001-v1",
          status: "active",
        },
        {
          id: DEV_SEED_IDS.participants.p2,
          participantId: "GNS-02",
          fullName: "Siti Aisyah",
          batch: 1,
          group: "Remaja",
          village: "Desa Utara",
          qrToken: "qr-dev-gns-0002-v1",
          status: "active",
        },
        {
          id: DEV_SEED_IDS.participants.p3,
          participantId: "GNS-03",
          fullName: "Budi Santoso",
          batch: 1,
          group: "Praremaja",
          village: "Desa Selatan",
          qrToken: "qr-dev-gns-0003-v1",
          status: "active",
        },
        {
          id: DEV_SEED_IDS.participants.p4,
          participantId: "GNS-04",
          fullName: "Nadia Rahma",
          batch: 1,
          group: "Praremaja",
          village: "Desa Selatan",
          qrToken: "qr-dev-gns-0004-v1",
          status: "active",
        },
        {
          id: DEV_SEED_IDS.participants.p5,
          participantId: "GNS-05",
          fullName: "Rizki Pratama",
          batch: 1,
          group: "Muda-Mudi",
          village: "Desa Barat",
          qrToken: "qr-dev-gns-0005-v1",
          status: "active",
        },
        {
          id: DEV_SEED_IDS.participants.p6,
          participantId: "GNS-06",
          fullName: "Dewi Lestari",
          batch: 1,
          group: "Muda-Mudi",
          village: "Desa Barat",
          qrToken: "qr-dev-gns-0006-v1",
          status: "active",
        },
        {
          id: DEV_SEED_IDS.participants.p7,
          participantId: "GNS-07",
          fullName: "Hafiz Ramadhan",
          batch: 1,
          group: "Caberawit",
          village: "Desa Utara",
          qrToken: "qr-dev-gns-0007-v1",
          status: "active",
        },
        {
          id: DEV_SEED_IDS.participants.p8Inactive,
          participantId: "GNS-08",
          fullName: "Fajar Hidayat (Nonaktif)",
          batch: 1,
          group: "Remaja",
          village: "Desa Selatan",
          qrToken: "qr-dev-gns-0008-v1",
          status: "inactive",
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(sessions)
      .values([
        {
          id: DEV_SEED_IDS.sessions.completed,
          sessionName: "Pengajian Rutin Pekan 1",
          sessionDate: "2026-12-06",
          startTime: "08:00:00",
          endTime: "10:30:00",
          status: "completed",
          createdBy: DEV_SEED_IDS.adminUserId,
        },
        {
          id: DEV_SEED_IDS.sessions.ongoing,
          sessionName: "Pengajian Rutin Pekan 3",
          sessionDate: "2026-12-19",
          startTime: "19:00:00",
          endTime: "21:00:00",
          status: "ongoing",
          createdBy: DEV_SEED_IDS.panitiaActiveUserId,
        },
        {
          id: DEV_SEED_IDS.sessions.scheduled,
          sessionName: "Pengajian Akhir Tahun",
          sessionDate: "2026-12-27",
          startTime: "08:00:00",
          endTime: "11:00:00",
          status: "scheduled",
          createdBy: DEV_SEED_IDS.adminUserId,
        },
      ])
      .onConflictDoNothing();

    // Historical completed session includes p8Inactive (was active when session was created).
    const completedParticipantIds = [...activeParticipantIds, DEV_SEED_IDS.participants.p8Inactive];

    await tx
      .insert(sessionParticipants)
      .values([
        ...completedParticipantIds.map((participantId) => ({
          sessionId: DEV_SEED_IDS.sessions.completed,
          participantId,
        })),
        ...activeParticipantIds.map((participantId) => ({
          sessionId: DEV_SEED_IDS.sessions.ongoing,
          participantId,
        })),
        ...activeParticipantIds.map((participantId) => ({
          sessionId: DEV_SEED_IDS.sessions.scheduled,
          participantId,
        })),
      ])
      .onConflictDoNothing();

    await tx
      .insert(attendance)
      .values([
        // Completed session — illustrates all 4 statuses & Stayed Until the End states
        {
          sessionId: DEV_SEED_IDS.sessions.completed,
          participantId: DEV_SEED_IDS.participants.p1,
          attendanceStatus: "present",
          stayedUntilEnd: true,
          recordedBy: DEV_SEED_IDS.panitiaActiveUserId,
        },
        {
          sessionId: DEV_SEED_IDS.sessions.completed,
          participantId: DEV_SEED_IDS.participants.p2,
          attendanceStatus: "present",
          stayedUntilEnd: true,
          recordedBy: DEV_SEED_IDS.panitiaActiveUserId,
        },
        {
          sessionId: DEV_SEED_IDS.sessions.completed,
          participantId: DEV_SEED_IDS.participants.p3,
          attendanceStatus: "present",
          stayedUntilEnd: false,
          recordedBy: DEV_SEED_IDS.panitiaActiveUserId,
        },
        {
          sessionId: DEV_SEED_IDS.sessions.completed,
          participantId: DEV_SEED_IDS.participants.p4,
          attendanceStatus: "sick",
          stayedUntilEnd: null,
          recordedBy: DEV_SEED_IDS.panitiaActiveUserId,
        },
        {
          sessionId: DEV_SEED_IDS.sessions.completed,
          participantId: DEV_SEED_IDS.participants.p5,
          attendanceStatus: "excused",
          stayedUntilEnd: null,
          recordedBy: DEV_SEED_IDS.panitiaActiveUserId,
        },
        {
          sessionId: DEV_SEED_IDS.sessions.completed,
          participantId: DEV_SEED_IDS.participants.p6,
          attendanceStatus: "absent",
          stayedUntilEnd: null,
          recordedBy: DEV_SEED_IDS.adminUserId,
        },
        {
          sessionId: DEV_SEED_IDS.sessions.completed,
          participantId: DEV_SEED_IDS.participants.p7,
          attendanceStatus: "present",
          stayedUntilEnd: true,
          recordedBy: DEV_SEED_IDS.panitiaActiveUserId,
        },
        {
          sessionId: DEV_SEED_IDS.sessions.completed,
          participantId: DEV_SEED_IDS.participants.p8Inactive,
          attendanceStatus: "present",
          stayedUntilEnd: true,
          recordedBy: DEV_SEED_IDS.panitiaActiveUserId,
        },
        // Ongoing session — mix of Present (unconfirmed stayedUntilEnd = null) and Absent
        ...activeParticipantIds.map((participantId, idx) => ({
          sessionId: DEV_SEED_IDS.sessions.ongoing,
          participantId,
          attendanceStatus: (idx < 3 ? "present" : "absent") as "present" | "absent",
          stayedUntilEnd: null,
          recordedBy: DEV_SEED_IDS.panitiaActiveUserId,
        })),
        // Scheduled session — all active participants initialized as Absent with NULL stayedUntilEnd
        ...activeParticipantIds.map((participantId) => ({
          sessionId: DEV_SEED_IDS.sessions.scheduled,
          participantId,
          attendanceStatus: "absent" as const,
          stayedUntilEnd: null,
          recordedBy: DEV_SEED_IDS.adminUserId,
        })),
      ])
      .onConflictDoNothing();

    const existingAudit = await tx.select({ value: count() }).from(auditLogs);
    if ((existingAudit[0]?.value ?? 0) === 0) {
      await tx.insert(auditLogs).values([
        {
          actorId: DEV_SEED_IDS.adminUserId,
          actorName: "Admin GENSUS",
          actorRole: "admin",
          action: "SESSION_CREATE",
          targetType: "session",
          targetId: DEV_SEED_IDS.sessions.completed,
          summary: "Membuat sesi Pengajian Rutin Pekan 1 (seed development)",
          beforeValue: null,
          afterValue: {
            sessionName: "Pengajian Rutin Pekan 1",
            status: "scheduled",
          },
        },
        {
          actorId: DEV_SEED_IDS.panitiaActiveUserId,
          actorName: "Panitia Lapangan 1",
          actorRole: "panitia",
          action: "ATTENDANCE_STAYED",
          targetType: "attendance",
          targetId: DEV_SEED_IDS.sessions.completed,
          summary: "Closing Roll Call selesai untuk Pengajian Rutin Pekan 1",
          beforeValue: { stayedUntilEnd: null },
          afterValue: { stayedUntilEnd: true },
        },
      ]);
    }
  });

  const [usersRow] = await db.select({ value: count() }).from(authUsers);
  const [participantsRow] = await db.select({ value: count() }).from(participants);
  const [sessionsRow] = await db.select({ value: count() }).from(sessions);
  const [spRow] = await db.select({ value: count() }).from(sessionParticipants);
  const [attendanceRow] = await db.select({ value: count() }).from(attendance);
  const [auditRow] = await db.select({ value: count() }).from(auditLogs);

  return {
    users: usersRow?.value ?? 0,
    participants: participantsRow?.value ?? 0,
    sessions: sessionsRow?.value ?? 0,
    sessionParticipants: spRow?.value ?? 0,
    attendance: attendanceRow?.value ?? 0,
    auditLogs: auditRow?.value ?? 0,
  };
}
