import type { Database } from "@/lib/db";
import type { ParticipantStatus } from "@/lib/db/schema";
import { type AuthenticatedActor, assertPermission } from "@/modules/auth-access/permissions";
import {
  createParticipantRepo,
  deleteParticipantRepo,
  getParticipantDetailRepo,
  listParticipantSwitcherOptionsRepo,
  listParticipantsRepo,
  regenerateQrTokenRepo,
  resolveDefaultParticipantIdRepo,
  setParticipantStatusRepo,
  updateParticipantRepo,
} from "./lib/store";
import type {
  CreateParticipantInput,
  ParticipantDetailResult,
  ParticipantListFilters,
  ParticipantListResult,
  ParticipantProfilePageData,
  ParticipantRecord,
  ParticipantSwitcherOption,
  UpdateParticipantInput,
} from "./types";

export async function listParticipants(
  db: Database,
  actor: AuthenticatedActor,
  filters?: ParticipantListFilters,
): Promise<ParticipantListResult> {
  assertPermission(actor, "participant:read");
  return listParticipantsRepo(db, filters);
}

export async function getParticipantDetail(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
): Promise<ParticipantDetailResult> {
  assertPermission(actor, "participant:read");
  return getParticipantDetailRepo(db, id);
}

export async function listParticipantSwitcherOptions(
  db: Database,
  actor: AuthenticatedActor,
): Promise<ParticipantSwitcherOption[]> {
  assertPermission(actor, "participant:read");
  return listParticipantSwitcherOptionsRepo(db);
}

export async function resolveDefaultParticipantId(
  db: Database,
  actor: AuthenticatedActor,
): Promise<string | null> {
  assertPermission(actor, "participant:read");
  return resolveDefaultParticipantIdRepo(db);
}

export async function getParticipantProfilePageData(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
): Promise<ParticipantProfilePageData> {
  assertPermission(actor, "participant:read");
  const [detail, switcherOptions] = await Promise.all([
    getParticipantDetailRepo(db, id),
    listParticipantSwitcherOptionsRepo(db),
  ]);
  return {
    detail,
    switcherOptions,
  };
}

export async function createParticipant(
  db: Database,
  actor: AuthenticatedActor,
  input: CreateParticipantInput,
): Promise<ParticipantRecord> {
  assertPermission(actor, "participant:manage", "Hanya Admin yang dapat menambah Participant.");
  return createParticipantRepo(db, actor, input);
}

export async function updateParticipant(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  input: UpdateParticipantInput,
): Promise<ParticipantRecord> {
  assertPermission(actor, "participant:manage", "Hanya Admin yang dapat mengubah Participant.");
  return updateParticipantRepo(db, actor, id, input);
}

export async function setParticipantStatus(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  status: ParticipantStatus,
): Promise<ParticipantRecord> {
  assertPermission(
    actor,
    "participant:manage",
    "Hanya Admin yang dapat mengubah status Participant.",
  );
  return setParticipantStatusRepo(db, actor, id, status);
}

export async function regenerateParticipantQrToken(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
): Promise<ParticipantRecord> {
  assertPermission(
    actor,
    "participant:qr:manage",
    "Hanya Admin yang dapat meregenerasi QR Token Participant.",
  );
  return regenerateQrTokenRepo(db, actor, id);
}

export async function deleteParticipant(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
): Promise<{ id: string }> {
  assertPermission(actor, "participant:manage", "Hanya Admin yang dapat menghapus Participant.");
  return deleteParticipantRepo(db, actor, id);
}
