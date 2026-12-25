import type { AccountStatus, SessionStatus, UserRole } from "@/lib/db/schema";
import { ForbiddenError } from "@/lib/errors";

export interface AuthenticatedActor {
  id: string;
  fullName: string;
  email: string;
  username: string | null;
  role: UserRole;
  accountStatus: AccountStatus;
  mustChangePassword: boolean;
}

export type AppPermission =
  | "dashboard:admin"
  | "dashboard:panitia"
  | "participant:read"
  | "participant:manage"
  | "participant:qr:manage"
  | "committee:read"
  | "committee:manage"
  | "session:read"
  | "session:create"
  | "session:start"
  | "session:complete"
  | "session:cancel"
  | "session:delete"
  | "attendance:read"
  | "attendance:write:scheduled"
  | "attendance:write:ongoing"
  | "attendance:write:completed"
  | "closing_roll_call:ongoing"
  | "closing_roll_call:correct"
  | "report:read"
  | "report:export"
  | "audit:read";

/**
 * Exact 1-to-1 RBAC matrix from Master PRD v2.0 Section 6.
 */
const ROLE_PERMISSIONS: Record<UserRole, ReadonlySet<AppPermission>> = {
  admin: new Set<AppPermission>([
    "dashboard:admin",
    "dashboard:panitia",
    "participant:read",
    "participant:manage",
    "participant:qr:manage",
    "committee:read",
    "committee:manage",
    "session:read",
    "session:create",
    "session:start",
    "session:complete",
    "session:cancel",
    "session:delete",
    "attendance:read",
    "attendance:write:scheduled",
    "attendance:write:ongoing",
    "attendance:write:completed",
    "closing_roll_call:ongoing",
    "closing_roll_call:correct",
    "report:read",
    "report:export",
    "audit:read",
  ]),
  panitia: new Set<AppPermission>([
    "dashboard:panitia",
    "participant:read",
    "session:read",
    "session:create",
    "session:start",
    "session:complete",
    "attendance:read",
    "attendance:write:ongoing",
    "closing_roll_call:ongoing",
    "report:read",
  ]),
};

export function hasPermission(role: UserRole, permission: AppPermission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function assertPermission(
  actor: Pick<AuthenticatedActor, "role">,
  permission: AppPermission,
  message?: string,
): void {
  if (!hasPermission(actor.role, permission)) {
    throw new ForbiddenError(message ?? "Anda tidak memiliki izin untuk melakukan tindakan ini.");
  }
}

/**
 * PRD 6.1, 6.2, 11.5:
 * - Admin may modify attendance on Scheduled, Ongoing, and Completed sessions (never Cancelled).
 * - Panitia may modify attendance ONLY on Ongoing sessions.
 */
export function canMutateAttendance(role: UserRole, sessionStatus: SessionStatus): boolean {
  if (sessionStatus === "cancelled") {
    return false;
  }

  if (sessionStatus === "ongoing") {
    return hasPermission(role, "attendance:write:ongoing");
  }

  if (sessionStatus === "scheduled") {
    return hasPermission(role, "attendance:write:scheduled");
  }

  return hasPermission(role, "attendance:write:completed");
}

/**
 * PRD 13.3:
 * - Panitia may perform Closing Roll Call while session is Ongoing.
 * - Admin may also correct Stayed Until the End on Completed sessions.
 */
export function canManageClosingRollCall(role: UserRole, sessionStatus: SessionStatus): boolean {
  if (sessionStatus === "ongoing") {
    return hasPermission(role, "closing_roll_call:ongoing");
  }

  if (sessionStatus === "completed") {
    return hasPermission(role, "closing_roll_call:correct");
  }

  return false;
}
