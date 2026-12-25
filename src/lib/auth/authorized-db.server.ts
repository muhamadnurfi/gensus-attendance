import { getRequestHeaders } from "@tanstack/react-start/server";
import { createDb, type Database } from "@/lib/db";
import { getServerRuntimeEnv } from "@/lib/env.server";
import type { AppPermission, AuthenticatedActor } from "@/modules/auth-access/permissions";
import { getAuthenticatedActor, requireAuthenticatedActor } from "@/modules/auth-access/server";

function toWebHeaders(raw: Headers | Record<string, string | undefined>): Headers {
  if (raw instanceof Headers) {
    return raw;
  }
  const headers = new Headers();
  for (const [key, value] of Object.entries(raw)) {
    if (value !== undefined) {
      headers.set(key, value);
    }
  }
  return headers;
}

export async function getCurrentActorFromRequest(): Promise<AuthenticatedActor | null> {
  const env = await getServerRuntimeEnv();
  if (!env.hyperdrive && !env.databaseUrl) {
    return null;
  }

  const headers = toWebHeaders(getRequestHeaders());
  const conn = createDb(env);
  try {
    return await getAuthenticatedActor(conn.db, env, headers);
  } finally {
    await conn.close();
  }
}

export async function runWithAuthorizedDb<T>(
  requiredPermission: AppPermission | undefined,
  callback: (ctx: { db: Database; actor: AuthenticatedActor }) => Promise<T>,
  options?: { allowPasswordResetPending?: boolean },
): Promise<T> {
  const env = await getServerRuntimeEnv();
  const headers = toWebHeaders(getRequestHeaders());
  const conn = createDb(env);
  try {
    const actor = await requireAuthenticatedActor(
      conn.db,
      env,
      headers,
      requiredPermission,
      options,
    );
    return await callback({ db: conn.db, actor });
  } finally {
    await conn.close();
  }
}
