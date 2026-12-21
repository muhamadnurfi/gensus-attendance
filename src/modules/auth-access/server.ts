import type { Database } from "@/lib/db";
import type { RuntimeEnv } from "@/lib/env";
import { UnauthorizedError } from "@/lib/errors";
import {
  type CreateAuthOptions,
  createBetterAuthInstance,
  resolveAuthenticatedActor,
  SESSION_MAX_AGE_SECONDS,
} from "./lib/better-auth";
import { hashPasswordPbkdf2, PBKDF2_ITERATIONS, verifyPasswordPbkdf2 } from "./lib/password";
import { type AppPermission, type AuthenticatedActor, assertPermission } from "./permissions";

export type { CreateAuthOptions };
export { PBKDF2_ITERATIONS, SESSION_MAX_AGE_SECONDS };

export async function hashPassword(password: string): Promise<string> {
  return hashPasswordPbkdf2(password);
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return verifyPasswordPbkdf2(password, storedHash);
}

export function createAuth(
  db: Database,
  env: Pick<RuntimeEnv, "appEnv" | "betterAuthSecret" | "betterAuthUrl">,
  options?: CreateAuthOptions,
) {
  return createBetterAuthInstance(db, env, options);
}

export async function getAuthenticatedActor(
  db: Database,
  env: Pick<RuntimeEnv, "appEnv" | "betterAuthSecret" | "betterAuthUrl">,
  headers: Headers,
  options?: CreateAuthOptions,
): Promise<AuthenticatedActor | null> {
  return resolveAuthenticatedActor(db, env, headers, options);
}

export async function requireAuthenticatedActor(
  db: Database,
  env: Pick<RuntimeEnv, "appEnv" | "betterAuthSecret" | "betterAuthUrl">,
  headers: Headers,
  requiredPermission?: AppPermission,
  options?: CreateAuthOptions,
): Promise<AuthenticatedActor> {
  const actor = await resolveAuthenticatedActor(db, env, headers, options);
  if (!actor) {
    throw new UnauthorizedError();
  }

  if (requiredPermission) {
    assertPermission(actor, requiredPermission);
  }

  return actor;
}
