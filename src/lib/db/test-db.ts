import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";

export interface TestDatabaseConnection {
  db: PgliteDatabase<typeof schema>;
  client: PGlite;
  close: () => Promise<void>;
}

const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../../../drizzle");

/**
 * Creates an isolated in-memory PostgreSQL (PGLite) instance and applies the
 * exact versioned Drizzle SQL migrations from `./drizzle`.
 */
export async function createTestDb(): Promise<TestDatabaseConnection> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

  return {
    db,
    client,
    close: async () => {
      await client.close();
    },
  };
}
