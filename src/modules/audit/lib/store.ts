import { and, count, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import type { Database } from "@/lib/db";
import { auditLogs } from "@/lib/db/schema";
import type {
  AuditLogEntryInput,
  AuditLogListResult,
  AuditLogQueryFilters,
  AuditSnapshot,
} from "../types";

export async function insertAuditLog(
  db: Database,
  entry: AuditLogEntryInput,
): Promise<{ id: string }> {
  const [created] = await db
    .insert(auditLogs)
    .values({
      actorId: entry.actorId,
      actorName: entry.actorName,
      actorRole: entry.actorRole,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      summary: entry.summary,
      beforeValue: entry.beforeValue ?? null,
      afterValue: entry.afterValue ?? null,
    })
    .returning({ id: auditLogs.id });

  if (!created) {
    throw new Error("Failed to insert append-only audit log entry.");
  }

  return created;
}

export async function queryAuditLogs(
  db: Database,
  filters: AuditLogQueryFilters = {},
): Promise<AuditLogListResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
  const offset = (page - 1) * pageSize;

  const conditions = [];

  if (filters.action) {
    conditions.push(eq(auditLogs.action, filters.action));
  }

  if (filters.actorRole) {
    conditions.push(eq(auditLogs.actorRole, filters.actorRole));
  }

  if (filters.dateFrom) {
    conditions.push(gte(auditLogs.timestamp, new Date(`${filters.dateFrom}T00:00:00+07:00`)));
  }

  if (filters.dateTo) {
    conditions.push(lte(auditLogs.timestamp, new Date(`${filters.dateTo}T23:59:59.999+07:00`)));
  }

  const trimmedSearch = filters.search?.trim();
  if (trimmedSearch) {
    const pattern = `%${trimmedSearch}%`;
    conditions.push(
      or(
        ilike(auditLogs.summary, pattern),
        ilike(auditLogs.actorName, pattern),
        ilike(auditLogs.targetId, pattern),
        sql`${auditLogs.action}::text ILIKE ${pattern}`,
      ),
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [totalRows, rows] = await Promise.all([
    db.select({ value: count() }).from(auditLogs).where(whereClause),
    db
      .select()
      .from(auditLogs)
      .where(whereClause)
      .orderBy(desc(auditLogs.timestamp), desc(auditLogs.id))
      .limit(pageSize)
      .offset(offset),
  ]);
  const [totalRow] = totalRows;

  return {
    items: rows.map((row) => ({
      id: row.id,
      timestamp: row.timestamp.toISOString(),
      actorId: row.actorId,
      actorName: row.actorName,
      actorRole: row.actorRole,
      action: row.action,
      targetType: row.targetType,
      targetId: row.targetId,
      summary: row.summary,
      beforeValue: (row.beforeValue as AuditSnapshot | null) ?? null,
      afterValue: (row.afterValue as AuditSnapshot | null) ?? null,
    })),
    total: totalRow?.value ?? 0,
    page,
    pageSize,
  };
}
