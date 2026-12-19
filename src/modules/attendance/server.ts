import type { Database } from "@/lib/db";
import { type AuthenticatedActor, assertPermission } from "@/modules/auth-access/permissions";
import {
  getClosingRollCallRepo,
  recordQrAttendanceRepo,
  updateAttendanceStatusRepo,
  updateStayedUntilEndRepo,
} from "./lib/store";
import type {
  AttendanceMutationResult,
  ClosingRollCallResult,
  RecordQrAttendanceInput,
  UpdateAttendanceStatusInput,
  UpdateStayedUntilEndInput,
} from "./types";

export async function recordQrAttendance(
  db: Database,
  actor: AuthenticatedActor,
  input: RecordQrAttendanceInput,
): Promise<AttendanceMutationResult> {
  assertPermission(actor, "attendance:write:ongoing");
  return recordQrAttendanceRepo(db, actor, input);
}

export async function updateAttendanceStatus(
  db: Database,
  actor: AuthenticatedActor,
  input: UpdateAttendanceStatusInput,
): Promise<AttendanceMutationResult> {
  // Fine-grained status-aware RBAC (scheduled/ongoing/completed) is enforced inside the store.
  assertPermission(actor, "attendance:read");
  return updateAttendanceStatusRepo(db, actor, input);
}

export async function updateStayedUntilEnd(
  db: Database,
  actor: AuthenticatedActor,
  input: UpdateStayedUntilEndInput,
): Promise<AttendanceMutationResult> {
  assertPermission(actor, "attendance:read");
  return updateStayedUntilEndRepo(db, actor, input);
}

export async function getClosingRollCall(
  db: Database,
  actor: AuthenticatedActor,
  sessionId: string,
): Promise<ClosingRollCallResult> {
  assertPermission(actor, "attendance:read");
  return getClosingRollCallRepo(db, sessionId);
}
