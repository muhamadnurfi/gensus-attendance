import { z } from "zod";

export const AppEnvSchema = z.enum(["development", "test", "production"]);
export type AppEnv = z.infer<typeof AppEnvSchema>;

export interface HyperdriveBinding {
  connectionString: string;
}

export interface RuntimeEnvInput {
  APP_ENV?: string;
  DATABASE_URL?: string;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  HYPERDRIVE?: HyperdriveBinding;
}

export interface RuntimeEnv {
  appEnv: AppEnv;
  databaseUrl?: string;
  betterAuthSecret?: string;
  betterAuthUrl?: string;
  hyperdrive?: HyperdriveBinding;
}

export function parseRuntimeEnv(raw: RuntimeEnvInput = {}): RuntimeEnv {
  const appEnvResult = AppEnvSchema.safeParse(raw.APP_ENV ?? "development");
  const appEnv: AppEnv = appEnvResult.success ? appEnvResult.data : "development";

  return {
    appEnv,
    databaseUrl: raw.DATABASE_URL || undefined,
    betterAuthSecret: raw.BETTER_AUTH_SECRET || undefined,
    betterAuthUrl: raw.BETTER_AUTH_URL || undefined,
    hyperdrive: raw.HYPERDRIVE,
  };
}

export function getProcessRuntimeEnv(): RuntimeEnv {
  return parseRuntimeEnv({
    APP_ENV: process.env.APP_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
  });
}

/**
 * Guardrail for development-only scripts (seeds, resets, test helpers).
 * Refuses to proceed whenever APP_ENV is "production" or connection targets look like prod.
 */
export function assertNotProduction(env: Pick<RuntimeEnv, "appEnv" | "databaseUrl">): void {
  if (env.appEnv === "production") {
    throw new Error("Refusing to run development/test operation against production APP_ENV.");
  }

  if (env.databaseUrl && /gensus[-_]?prod/i.test(env.databaseUrl)) {
    throw new Error(
      "Refusing to run development/test operation against a production database URL.",
    );
  }
}
