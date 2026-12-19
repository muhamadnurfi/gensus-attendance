import type { DatabaseHealthResult } from "@/lib/db";
import type { AppEnv } from "@/lib/env";

export interface HealthEvaluationInput {
  appEnv: AppEnv;
  database: DatabaseHealthResult;
  now?: Date;
}

export interface SystemHealthReport {
  app: "gensus-attendance";
  status: "ok" | "degraded";
  env: AppEnv;
  database: DatabaseHealthResult;
  timestamp: string;
}

export function computeHealthReport(input: HealthEvaluationInput): SystemHealthReport {
  const isDegraded = input.database.status === "error";

  return {
    app: "gensus-attendance",
    status: isDegraded ? "degraded" : "ok",
    env: input.appEnv,
    database: input.database,
    timestamp: (input.now ?? new Date()).toISOString(),
  };
}
