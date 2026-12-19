import { defineConfig } from "drizzle-kit";

// `drizzle-kit generate` only inspects TypeScript schema files and does not connect to a database.
// `drizzle-kit migrate` / `studio` require DATABASE_URL_DIRECT (loaded via --env-file-if-exists=.env.local).
const directUrl =
  process.env.DATABASE_URL_DIRECT ??
  process.env.DATABASE_URL ??
  "postgresql://localhost:5432/gensus_dev";

export default defineConfig({
  schema: "./src/lib/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: directUrl,
  },
  strict: true,
  verbose: true,
});
