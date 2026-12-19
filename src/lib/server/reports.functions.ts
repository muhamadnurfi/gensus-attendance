import { createServerFn } from "@tanstack/react-start";
import { runWithAuthorizedDb } from "@/lib/auth/authorized-db.server";
import { getMonthlyRecap, getSessionHistory } from "@/modules/reports/server";
import type {
  MonthlyRecapFilters,
  MonthlyRecapResult,
  SessionHistoryFilters,
  SessionHistoryResult,
} from "@/modules/reports/types";

export const getSessionHistoryFn = createServerFn({ method: "GET" })
  .validator((input: SessionHistoryFilters | undefined) => input)
  .handler(async ({ data }): Promise<SessionHistoryResult> => {
    return runWithAuthorizedDb("report:read", ({ db, actor }) =>
      getSessionHistory(db, actor, data),
    );
  });

export const getMonthlyRecapFn = createServerFn({ method: "GET" })
  .validator((input: MonthlyRecapFilters) => input)
  .handler(async ({ data }): Promise<MonthlyRecapResult> => {
    return runWithAuthorizedDb("report:read", ({ db, actor }) => getMonthlyRecap(db, actor, data));
  });
