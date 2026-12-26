import type { Database } from "@/lib/db";
import { type AuthenticatedActor, assertPermission } from "@/modules/auth-access/permissions";
import { queryAttendanceAnalytics } from "./lib/analytics";
import { queryDailyReport } from "./lib/daily-report";
import { queryAdminDashboard, queryPanitiaDashboard } from "./lib/dashboard";
import { queryMonthlyRecap, querySessionHistory } from "./lib/recap";
import type {
  AdminDashboardData,
  AnalyticsFilters,
  AnalyticsResult,
  DailyReportFilters,
  DailyReportResult,
  MonthlyRecapFilters,
  MonthlyRecapResult,
  PanitiaDashboardData,
  SessionHistoryFilters,
  SessionHistoryResult,
} from "./types";

export async function getAdminDashboard(
  db: Database,
  actor: AuthenticatedActor,
  now?: Date,
): Promise<AdminDashboardData> {
  assertPermission(actor, "dashboard:admin", "Hanya Admin yang dapat mengakses Dashboard Admin.");
  return queryAdminDashboard(db, now);
}

export async function getPanitiaDashboard(
  db: Database,
  actor: AuthenticatedActor,
): Promise<PanitiaDashboardData> {
  assertPermission(actor, "dashboard:panitia");
  return queryPanitiaDashboard(db);
}

export async function getSessionHistory(
  db: Database,
  actor: AuthenticatedActor,
  filters?: SessionHistoryFilters,
): Promise<SessionHistoryResult> {
  assertPermission(actor, "report:read");
  return querySessionHistory(db, filters);
}

export async function getMonthlyRecap(
  db: Database,
  actor: AuthenticatedActor,
  filters: MonthlyRecapFilters,
): Promise<MonthlyRecapResult> {
  assertPermission(actor, "report:read");
  return queryMonthlyRecap(db, filters);
}

export async function getDailyReport(
  db: Database,
  actor: AuthenticatedActor,
  filters?: DailyReportFilters,
  now?: Date,
): Promise<DailyReportResult> {
  assertPermission(actor, "report:read");
  return queryDailyReport(db, filters, now);
}

export async function getAttendanceAnalytics(
  db: Database,
  actor: AuthenticatedActor,
  filters?: AnalyticsFilters,
): Promise<AnalyticsResult> {
  assertPermission(actor, "report:read");
  return queryAttendanceAnalytics(db, filters);
}
