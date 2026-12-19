import type { AuthenticatedActor } from "@/modules/auth-access/permissions";

/**
 * Client-only short-lived cache for `_app` layout navigation.
 * Eliminates a redundant sequential `/_app` auth round-trip on every tab click.
 *
 * Security note (PRD 6.3 & 7.3):
 * - NEVER used on the server (SSR always validates live against PostgreSQL).
 * - Every server function (`runWithAuthorizedDb`) STILL validates the signed session cookie,
 *   expiry, role, and `accountStatus` live in PostgreSQL on every request.
 */
let cachedActor: AuthenticatedActor | null = null;
let cachedAt = 0;
const CLIENT_ACTOR_TTL_MS = 60_000;

export function getCachedClientActor(): AuthenticatedActor | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (!cachedActor) {
    return null;
  }
  if (Date.now() - cachedAt > CLIENT_ACTOR_TTL_MS) {
    cachedActor = null;
    return null;
  }
  return cachedActor;
}

export function setCachedClientActor(actor: AuthenticatedActor | null): void {
  if (typeof window === "undefined") {
    return;
  }
  cachedActor = actor;
  cachedAt = actor ? Date.now() : 0;
}

export function clearCachedClientActor(): void {
  cachedActor = null;
  cachedAt = 0;
}
