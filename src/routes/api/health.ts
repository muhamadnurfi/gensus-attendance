import { createFileRoute } from "@tanstack/react-router";
import { checkDatabaseHealth } from "@/lib/db";
import { getServerRuntimeEnv } from "@/lib/env.server";
import { evaluateSystemHealth } from "@/modules/health";

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const env = await getServerRuntimeEnv();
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
