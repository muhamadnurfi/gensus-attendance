import type { Database } from "@/lib/db";
import type { UserRole } from "@/lib/db/schema";
import { ForbiddenError } from "@/lib/errors";
import { insertAuditLog, queryAuditLogs } from "./lib/store";
import type { AuditLogEntryInput, AuditLogListResult, AuditLogQueryFilters } from "./types";

export interface AuditViewerActor {
  id: string;
  role: UserRole;
}

/**
 * Append-only server-side Audit Log writer (PRD Section 16).
 * Accepts either a Database or Drizzle transaction so mutations and audit logs commit atomically.
 * By design, this module exposes NO update or delete functions.
 */
export async function recordAuditLog(
  db: Database,
  entry: AuditLogEntryInput,
): Promise<{ id: string }> {
  return insertAuditLog(db, entry);
}

/**
 * Admin-only read interface for Audit Logs (PRD Section 16.5).
 */
export async function listAuditLogs(
  db: Database,
  actor: AuditViewerActor,
  filters?: AuditLogQueryFilters,
): Promise<AuditLogListResult> {
  if (actor.role !== "admin") {
    throw new ForbiddenError("Hanya Admin yang dapat mengakses Audit Log.");
  }

  return queryAuditLogs(db, filters);
}
