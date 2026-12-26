import { createServerFn } from "@tanstack/react-start";
import { runWithAuthorizedDb } from "@/lib/auth/authorized-db.server";
import {
  getAttendanceAnalytics,
  getDailyReport,
  getMonthlyRecap,
  getSessionHistory,
} from "@/modules/reports/server";
import type {
  AnalyticsFilters,
  AnalyticsResult,
  DailyReportFilters,
  DailyReportResult,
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

export const getDailyReportFn = createServerFn({ method: "GET" })
  .validator((input: DailyReportFilters | undefined) => input)
  .handler(async ({ data }): Promise<DailyReportResult> => {
    return runWithAuthorizedDb("report:read", ({ db, actor }) => getDailyReport(db, actor, data));
  });

export const getAttendanceAnalyticsFn = createServerFn({ method: "GET" })
  .validator((input: AnalyticsFilters | undefined) => input)
  .handler(async ({ data }): Promise<AnalyticsResult> => {
    return runWithAuthorizedDb("report:read", ({ db, actor }) =>
      getAttendanceAnalytics(db, actor, data),
    );
  });
