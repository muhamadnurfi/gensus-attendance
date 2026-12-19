import type { AuditAction, AuditTargetType, UserRole } from "@/lib/db/schema";

export type AuditActorRole = UserRole | "anonymous" | "system";

export type AuditSnapshotValue =
  string | number | boolean | null | AuditSnapshotValue[] | { [key: string]: AuditSnapshotValue };

export type AuditSnapshot = { [key: string]: AuditSnapshotValue };

export interface AuditLogEntryInput {
  actorId: string | null;
  actorName: string;
  actorRole: AuditActorRole;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId?: string | null;
  summary: string;
  beforeValue?: Record<string, unknown> | null;
  afterValue?: Record<string, unknown> | null;
}

export interface AuditLogRecord {
  id: string;
  timestamp: string;
  actorId: string | null;
  actorName: string;
  actorRole: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string | null;
  summary: string;
  beforeValue: AuditSnapshot | null;
  afterValue: AuditSnapshot | null;
}

export interface AuditLogQueryFilters {
  search?: string;
  action?: AuditAction;
  actorRole?: UserRole;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}

export interface AuditLogListResult {
  items: AuditLogRecord[];
  total: number;
  page: number;
  pageSize: number;
}
