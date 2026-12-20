import {
  getProcessRuntimeEnv,
  type HyperdriveBinding,
  parseRuntimeEnv,
  type RuntimeEnv,
} from "./env";

interface CloudflareWorkerEnvShape {
  APP_ENV?: string;
  DATABASE_URL?: string;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  HYPERDRIVE?: HyperdriveBinding;
}

/**
 * Resolves RuntimeEnv on Cloudflare Workers (reading object bindings like HYPERDRIVE from `cloudflare:workers`)
 * while gracefully falling back to `process.env` in Node.js and Vitest runtimes (ADR 0001).
 */
export async function getServerRuntimeEnv(): Promise<RuntimeEnv> {
  try {
    const cfWorkers = (await import("cloudflare:workers")) as { env?: CloudflareWorkerEnvShape };
    if (cfWorkers?.env) {
      return parseRuntimeEnv({
        APP_ENV: cfWorkers.env.APP_ENV ?? process.env.APP_ENV,
        DATABASE_URL: cfWorkers.env.DATABASE_URL ?? process.env.DATABASE_URL,
        BETTER_AUTH_SECRET: cfWorkers.env.BETTER_AUTH_SECRET ?? process.env.BETTER_AUTH_SECRET,
        BETTER_AUTH_URL: cfWorkers.env.BETTER_AUTH_URL ?? process.env.BETTER_AUTH_URL,
        HYPERDRIVE: cfWorkers.env.HYPERDRIVE,
      });
    }
  } catch {
    // Running outside Cloudflare Workers (local Node CLI scripts, Vitest, etc.)
  }

  return getProcessRuntimeEnv();
}
