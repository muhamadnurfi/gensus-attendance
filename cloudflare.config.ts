import { bindings, defineConfig } from "@cloudflare/config/public";
import { loadEnv } from "vite";

const DEV_HYPERDRIVE_ID = "d8897012e4734c35a821d3401a8390d2";

export default defineConfig(({ mode }) => {
  const isProd = mode === "production";
  const isLocalDevServer = process.argv.includes("dev");
  const localEnv = isLocalDevServer ? loadEnv(mode ?? "development", process.cwd(), "") : {};
  const localConnectionString =
    process.env.DATABASE_URL || localEnv.DATABASE_URL || "postgresql://localhost:5432/gensus_dev";
  const prodHyperdriveId = process.env.CLOUDFLARE_PROD_HYPERDRIVE_ID?.trim() || undefined;

  return {
    worker: {
      name: isProd ? "gensus-attendance-prod" : "gensus-attendance-dev",
      compatibilityDate: "2026-12-16",
      compatibilityFlags: ["nodejs_compat"],
      entrypoint: "./src/server.ts",
      observability: {
        enabled: true,
      },
      env: {
        APP_ENV: bindings.text(isProd ? "production" : "development"),
        DATABASE_URL: bindings.secret(),
        BETTER_AUTH_SECRET: bindings.secret(),
        BETTER_AUTH_URL: bindings.secret(),
        ...(!isProd
          ? {
              HYPERDRIVE: bindings.hyperdrive({
                id: DEV_HYPERDRIVE_ID,
                ...(isLocalDevServer ? { dev: { connectionString: localConnectionString } } : {}),
              }),
            }
          : prodHyperdriveId
            ? {
                HYPERDRIVE: bindings.hyperdrive({
                  id: prodHyperdriveId,
                }),
              }
            : {}),
      },
    },
  };
});
