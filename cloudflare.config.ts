import { bindings, defineConfig } from "@cloudflare/config/public";

export default defineConfig(({ mode }) => {
  const isProd = mode === "production";

  return {
    worker: {
      name: isProd ? "gensus-attendance-prod" : "gensus-attendance-dev",
      compatibilityDate: "2026-12-19",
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
        // Uncomment after creating Hyperdrive configs in Cloudflare:
        // HYPERDRIVE: bindings.hyperdrive({
        //   id: isProd ? "<YOUR_PROD_HYPERDRIVE_ID>" : "<YOUR_DEV_HYPERDRIVE_ID>",
        // }),
      },
    },
  };
});
