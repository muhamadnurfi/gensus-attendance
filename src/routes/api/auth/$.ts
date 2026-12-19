import { createFileRoute } from "@tanstack/react-router";
import { createDb } from "@/lib/db";
import { getProcessRuntimeEnv } from "@/lib/env";
import { createAuth } from "@/modules/auth-access/server";

async function handleAuthRequest(request: Request): Promise<Response> {
  const env = getProcessRuntimeEnv();
  const conn = createDb(env);
  try {
    const auth = createAuth(conn.db, env);
    return await auth.handler(request);
  } finally {
    await conn.close();
  }
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => handleAuthRequest(request),
      POST: ({ request }) => handleAuthRequest(request),
    },
  },
});
