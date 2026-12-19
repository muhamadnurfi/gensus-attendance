import { createFileRoute } from "@tanstack/react-router";
import { checkDatabaseHealth } from "@/lib/db";
import { getProcessRuntimeEnv } from "@/lib/env";
import { evaluateSystemHealth } from "@/modules/health";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const env = getProcessRuntimeEnv();
        const dbHealth = await checkDatabaseHealth(env);
        const payload = evaluateSystemHealth({
          appEnv: env.appEnv,
          database: dbHealth,
        });

        return Response.json(payload, {
          status: payload.status === "degraded" ? 503 : 200,
        });
      },
    },
  },
});
