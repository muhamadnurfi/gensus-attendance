import type { Database } from "@/lib/db";
import type { AccountStatus } from "@/lib/db/schema";
import { type AuthenticatedActor, assertPermission } from "@/modules/auth-access/permissions";
import {
  createCommitteeRepo,
  listCommitteesRepo,
  resetCommitteePasswordRepo,
  setCommitteeStatusRepo,
  updateCommitteeRepo,
} from "./lib/store";
import type {
  CommitteeListFilters,
  CommitteeRecord,
  CreateCommitteeInput,
  UpdateCommitteeInput,
} from "./types";

export async function listCommittees(
  db: Database,
  actor: AuthenticatedActor,
  filters?: CommitteeListFilters,
): Promise<CommitteeRecord[]> {
  assertPermission(actor, "committee:read", "Hanya Admin yang dapat melihat daftar Committee.");
  return listCommitteesRepo(db, filters);
}

export async function createCommittee(
  db: Database,
  actor: AuthenticatedActor,
  input: CreateCommitteeInput,
): Promise<CommitteeRecord> {
  assertPermission(actor, "committee:manage", "Hanya Admin yang dapat membuat akun Committee.");
  return createCommitteeRepo(db, actor, input);
}

export async function updateCommittee(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  input: UpdateCommitteeInput,
): Promise<CommitteeRecord> {
  assertPermission(actor, "committee:manage", "Hanya Admin yang dapat mengubah akun Committee.");
  return updateCommitteeRepo(db, actor, id, input);
}

export async function setCommitteeStatus(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  accountStatus: AccountStatus,
): Promise<CommitteeRecord> {
  assertPermission(
    actor,
    "committee:manage",
    "Hanya Admin yang dapat mengubah status akun Committee.",
  );
  return setCommitteeStatusRepo(db, actor, id, accountStatus);
}

export async function resetCommitteePassword(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  newPassword: string,
): Promise<{ id: string }> {
  assertPermission(actor, "committee:manage", "Hanya Admin yang dapat mereset password Committee.");
  return resetCommitteePasswordRepo(db, actor, id, newPassword);
}
