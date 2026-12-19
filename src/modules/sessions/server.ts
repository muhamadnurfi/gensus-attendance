import type { Database } from "@/lib/db";
import type { SessionStatus } from "@/lib/db/schema";
import { type AuthenticatedActor, assertPermission } from "@/modules/auth-access/permissions";
import {
  createSessionRepo,
  deleteSessionRepo,
  getSessionDetailRepo,
  listSessionsRepo,
  transitionSessionStatusRepo,
  updateSessionRepo,
} from "./lib/store";
import type {
  CreateSessionInput,
  SessionDetailFilters,
  SessionDetailResult,
  SessionListFilters,
  SessionListItem,
  SessionListResult,
  UpdateSessionInput,
} from "./types";

export async function listSessions(
  db: Database,
  actor: AuthenticatedActor,
  filters?: SessionListFilters,
): Promise<SessionListResult> {
  assertPermission(actor, "session:read");
  return listSessionsRepo(db, filters);
}

export async function createSession(
  db: Database,
  actor: AuthenticatedActor,
  input: CreateSessionInput,
): Promise<SessionListItem> {
  assertPermission(actor, "session:create");
  return createSessionRepo(db, actor, input);
}

export async function updateSession(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  input: UpdateSessionInput,
): Promise<SessionListItem> {
  // Admin can update session metadata; Panitia cannot modify existing sessions outside lifecycle.
  assertPermission(actor, "session:cancel", "Hanya Admin yang dapat mengubah detail Session.");
  return updateSessionRepo(db, actor, id, input);
}

export async function transitionSessionStatus(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  nextStatus: SessionStatus,
): Promise<SessionListItem> {
  if (nextStatus === "ongoing") {
    assertPermission(actor, "session:start");
  } else if (nextStatus === "completed") {
    assertPermission(actor, "session:complete");
  } else if (nextStatus === "cancelled") {
    assertPermission(actor, "session:cancel", "Hanya Admin yang dapat membatalkan Session.");
  } else {
    assertPermission(actor, "session:cancel");
  }

  return transitionSessionStatusRepo(db, actor, id, nextStatus);
}

export async function deleteSession(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
): Promise<{ id: string }> {
  assertPermission(actor, "session:delete", "Hanya Admin yang dapat menghapus Session.");
  return deleteSessionRepo(db, actor, id);
}

export async function getSessionDetail(
  db: Database,
  actor: AuthenticatedActor,
  id: string,
  filters?: SessionDetailFilters,
): Promise<SessionDetailResult> {
  assertPermission(actor, "session:read");
  return getSessionDetailRepo(db, id, filters);
}
