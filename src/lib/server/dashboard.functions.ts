import { createServerFn } from "@tanstack/react-start";
import { runWithAuthorizedDb } from "@/lib/auth/authorized-db.server";
import { getAdminDashboard, getPanitiaDashboard } from "@/modules/reports/server";
import type { AdminDashboardData, PanitiaDashboardData } from "@/modules/reports/types";

export type RoleDashboardPayload =
  { role: "admin"; data: AdminDashboardData } | { role: "panitia"; data: PanitiaDashboardData };

export const getDashboardDataFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<RoleDashboardPayload> => {
    return runWithAuthorizedDb(undefined, async ({ db, actor }) => {
      if (actor.role === "admin") {
        const data = await getAdminDashboard(db, actor);
        return { role: "admin", data };
      }
      const data = await getPanitiaDashboard(db, actor);
      return { role: "panitia", data };
    });
  },
);
