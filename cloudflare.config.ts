import { bindings, defineConfig } from "@cloudflare/config/public";

const DEV_HYPERDRIVE_ID = "d8897012e4734c35a821d3401a8390d2";

export default defineConfig(({ mode }) => {
  const isProd = mode === "production";

  return {
    worker: {
      name: isProd ? "gensus-attendance-prod" : "gensus-attendance-dev",
      compatibilityDate: "2026-12-16",
      compatibilityFlags: ["nodejs_compat"],
      entrypoint: "@tanstack/react-start/server-entry",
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
              }),
            }
          : {}),
      },
    },
  };
});
