import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { getSessionCookie } from "better-auth/cookies";
import { admin, username } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { and, eq, gt } from "drizzle-orm";
import type { Database } from "@/lib/db";
import {
  authAccounts,
  authSessions,
  authUsers,
  authVerifications,
  type UserRole,
} from "@/lib/db/schema";
import type { RuntimeEnv } from "@/lib/env";
import { recordAuditLog } from "@/modules/audit/server";
import type { AuthenticatedActor } from "../permissions";
import { hashPasswordPbkdf2, verifyPasswordPbkdf2 } from "./password";

export interface CreateAuthOptions {
  /**
   * Set to false in Vitest integration tests outside TanStack Start request context.
   * Always true in runtime HTTP/SSR handlers.
   */
  includeTanStackCookies?: boolean;
}

const DEFAULT_DEV_SECRET = "gensus-local-dev-secret-change-me-at-least-32-chars";

/**
 * Maximum authenticated session lifetime (12 hours).
 * Enforced server-side via Better Auth cookie + `auth_sessions.expires_at` with session refresh disabled
 * so users must re-authenticate once 12 hours have elapsed.
 */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 12;

function resolveAuthSecret(env: Pick<RuntimeEnv, "appEnv" | "betterAuthSecret">): string {
  if (env.betterAuthSecret && env.betterAuthSecret.length >= 32) {
    return env.betterAuthSecret;
  }

  if (env.appEnv === "production") {
    throw new Error("BETTER_AUTH_SECRET (minimum 32 characters) is required in production.");
  }

  return DEFAULT_DEV_SECRET;
}

function normalizeRole(role: string | null | undefined): UserRole {
  return role === "admin" ? "admin" : "panitia";
}

export function createBetterAuthInstance(
  db: Database,
  env: Pick<RuntimeEnv, "appEnv" | "betterAuthSecret" | "betterAuthUrl">,
  options: CreateAuthOptions = {},
) {
  const includeTanStackCookies = options.includeTanStackCookies ?? true;
  const secret = resolveAuthSecret(env);
  const baseURL = env.betterAuthUrl ?? "http://localhost:3000";

  const plugins = [
    username(),
    admin({
      defaultRole: "panitia",
      adminRoles: ["admin"],
    }),
    ...(includeTanStackCookies ? [tanstackStartCookies()] : []),
  ];

  // Track users already logged as inactive in session.create.before so hooks.after does not double-log.
  const inactiveAttemptTokens = new Set<string>();
  let isSignOutRequest = false;

  return betterAuth({
    secret,
    baseURL,
    trustedOrigins: [baseURL],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: authUsers,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
      },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      password: {
        hash: hashPasswordPbkdf2,
        verify: ({ hash, password }) => verifyPasswordPbkdf2(password, hash),
      },
    },
    user: {
      additionalFields: {
        accountStatus: {
          type: "string",
          defaultValue: "active",
          input: false,
        },
        mustChangePassword: {
          type: "boolean",
          defaultValue: false,
          input: false,
        },
      },
    },
    session: {
      expiresIn: SESSION_MAX_AGE_SECONDS, // 12 hours maximum lifetime
      updateAge: SESSION_MAX_AGE_SECONDS,
      disableSessionRefresh: true,
    },
    advanced: {
      database: {
        generateId: () => crypto.randomUUID(),
      },
      ipAddress: {
        ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"],
      },
    },
    plugins,
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const [user] = await db
              .select()
              .from(authUsers)
              .where(eq(authUsers.id, session.userId))
              .limit(1);

            if (user?.accountStatus !== "active" || user.banned) {
              if (user) {
                inactiveAttemptTokens.add(user.email.toLowerCase());
                if (user.username) {
                  inactiveAttemptTokens.add(user.username.toLowerCase());
                }
                await recordAuditLog(db, {
                  actorId: user.id,
                  actorName: user.name,
                  actorRole: normalizeRole(user.role),
                  action: "LOGIN_FAILED",
                  targetType: "auth",
                  targetId: user.id,
                  summary: `Login ditolak karena akun nonaktif (${user.email})`,
                  afterValue: { reason: "account_inactive" },
                });
              }

              throw new APIError("FORBIDDEN", {
                message: "Akun Anda berstatus nonaktif. Hubungi Admin.",
              });
            }

            return { data: session };
          },
        },
        delete: {
          before: async (session) => {
            if (!isSignOutRequest) {
              return;
            }
            const [user] = await db
              .select()
              .from(authUsers)
              .where(eq(authUsers.id, session.userId))
              .limit(1);
            if (user) {
              await recordAuditLog(db, {
                actorId: user.id,
                actorName: user.name,
                actorRole: normalizeRole(user.role),
                action: "LOGOUT",
                targetType: "auth",
                targetId: user.id,
                summary: `Pengguna logout (${user.email})`,
              });
            }
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-out") {
          isSignOutRequest = true;
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        const path = ctx.path;

        if (path === "/sign-out") {
          isSignOutRequest = false;
          return;
        }

        if (path === "/sign-in/email" || path === "/sign-in/username") {
          const newUser = ctx.context.newSession?.user;
          if (newUser) {
            await recordAuditLog(db, {
              actorId: newUser.id,
              actorName: newUser.name,
              actorRole: normalizeRole((newUser as { role?: string }).role),
              action: "LOGIN_SUCCESS",
              targetType: "auth",
              targetId: newUser.id,
              summary: `Login berhasil (${path === "/sign-in/username" ? "username" : "email"})`,
              afterValue: {
                method: path === "/sign-in/username" ? "username" : "email",
              },
            });
            return;
          }

          const body = (ctx.body ?? {}) as { email?: string; username?: string };
          const identifier = (body.email ?? body.username ?? "unknown").trim().toLowerCase();

          if (inactiveAttemptTokens.has(identifier)) {
            inactiveAttemptTokens.delete(identifier);
            return;
          }

          await recordAuditLog(db, {
            actorId: null,
            actorName: identifier || "unknown",
            actorRole: "anonymous",
            action: "LOGIN_FAILED",
            targetType: "auth",
            targetId: null,
            summary: `Percobaan login gagal untuk ${identifier || "pengguna tidak dikenal"}`,
            afterValue: {
              method: path === "/sign-in/username" ? "username" : "email",
              identifier,
            },
          });
        }
      }),
    },
  });
}

async function verifySignedCookieToken(
  rawCookieValue: string,
  secret: string,
): Promise<string | null> {
  const decoded = decodeURIComponent(rawCookieValue);
  const dotIdx = decoded.lastIndexOf(".");
  if (dotIdx <= 0) {
    return null;
  }

  const token = decoded.slice(0, dotIdx);
  const signatureB64 = decoded.slice(dotIdx + 1);
  if (!token || !signatureB64) {
    return null;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expectedMac = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token)),
  );

  // Decode standard base64 signature emitted by Better Auth
  let actualMac: Uint8Array;
  try {
    const binary = atob(signatureB64);
    actualMac = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      actualMac[i] = binary.charCodeAt(i);
    }
  } catch {
    return null;
  }

  if (actualMac.length !== expectedMac.length) {
    return null;
  }

  let diff = 0;
  for (let i = 0; i < expectedMac.length; i++) {
    diff |= (actualMac[i] ?? 0) ^ (expectedMac[i] ?? 0);
  }
  return diff === 0 ? token : null;
}

export async function resolveAuthenticatedActor(
  db: Database,
  env: Pick<RuntimeEnv, "appEnv" | "betterAuthSecret" | "betterAuthUrl">,
  headers: Headers,
  _options: CreateAuthOptions = {},
): Promise<AuthenticatedActor | null> {
  const rawCookie = getSessionCookie(headers);
  if (!rawCookie) {
    return null;
  }

  const secret = resolveAuthSecret(env);
  const token = await verifySignedCookieToken(rawCookie, secret);
  if (!token) {
    return null;
  }

  // Single indexed SQL INNER JOIN validates session expiry, revocation, role, accountStatus, and password reset status live in PostgreSQL.
  const [userRow] = await db
    .select({
      id: authUsers.id,
      name: authUsers.name,
      email: authUsers.email,
      username: authUsers.username,
      role: authUsers.role,
      accountStatus: authUsers.accountStatus,
      mustChangePassword: authUsers.mustChangePassword,
      banned: authUsers.banned,
    })
    .from(authSessions)
    .innerJoin(authUsers, eq(authSessions.userId, authUsers.id))
    .where(and(eq(authSessions.token, token), gt(authSessions.expiresAt, new Date())))
    .limit(1);

  if (userRow?.accountStatus !== "active" || userRow.banned) {
    return null;
  }

  return {
    id: userRow.id,
    fullName: userRow.name,
    email: userRow.email,
    username: userRow.username ?? null,
    role: userRow.role,
    accountStatus: userRow.accountStatus,
    mustChangePassword: userRow.mustChangePassword,
  };
}
