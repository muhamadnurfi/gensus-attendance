import { createServerFn } from "@tanstack/react-start";
import { runWithAuthorizedDb } from "@/lib/auth/authorized-db.server";
import { listAuditLogs } from "@/modules/audit/server";
import type { AuditLogListResult, AuditLogQueryFilters } from "@/modules/audit/types";

export const listAuditLogsFn = createServerFn({ method: "GET" })
  .validator((input: AuditLogQueryFilters | undefined) => input)
  .handler(async ({ data }): Promise<AuditLogListResult> => {
    return runWithAuthorizedDb("audit:read", ({ db, actor }) => listAuditLogs(db, actor, data));
  });
