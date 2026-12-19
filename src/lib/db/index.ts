import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import type { RuntimeEnv } from "../env";
import * as schema from "./schema";

export type Schema = typeof schema;
export type Database = PgDatabase<PgQueryResultHKT, Schema>;
export type NodeDatabase = NodePgDatabase<Schema>;

export interface DatabaseConnection {
  db: NodeDatabase;
  close: () => Promise<void>;
  source: "hyperdrive" | "direct-url";
}

export function resolveDatabaseConnectionString(
  env: Pick<RuntimeEnv, "hyperdrive" | "databaseUrl">,
): { connectionString: string; source: "hyperdrive" | "direct-url" } | null {
  if (env.hyperdrive?.connectionString) {
    return {
      connectionString: env.hyperdrive.connectionString,
      source: "hyperdrive",
    };
  }

  if (env.databaseUrl) {
    return {
      connectionString: env.databaseUrl,
      source: "direct-url",
    };
  }

  return null;
}

/**
 * Per-request database factory seam.
 * Uses Cloudflare Hyperdrive when bound on Workers, otherwise falls back to DATABASE_URL.
 * Never instantiate globally at module top-level in Cloudflare Workers.
 */
export function createDb(env: Pick<RuntimeEnv, "hyperdrive" | "databaseUrl">): DatabaseConnection {
  const resolved = resolveDatabaseConnectionString(env);
  if (!resolved) {
    throw new Error(
      "No database connection configured (missing HYPERDRIVE binding and DATABASE_URL).",
    );
  }

  const pool = new Pool({
    connectionString: resolved.connectionString,
    max: resolved.source === "hyperdrive" ? 4 : 2,
  });

  const db = drizzle(pool, { schema });

  return {
    db,
    source: resolved.source,
    close: async () => {
      await pool.end();
    },
  };
}

export interface DatabaseHealthResult {
  status: "connected" | "unconfigured" | "error";
  source?: "hyperdrive" | "direct-url";
}

export async function checkDatabaseHealth(
  env: Pick<RuntimeEnv, "hyperdrive" | "databaseUrl">,
): Promise<DatabaseHealthResult> {
  const resolved = resolveDatabaseConnectionString(env);
  if (!resolved) {
    return { status: "unconfigured" };
  }

  const connection = createDb(env);
  try {
    await connection.db.execute(sql`SELECT 1`);
    return { status: "connected", source: connection.source };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown database error";
    console.error(`[db:health] Connection check failed (${connection.source}): ${message}`);
    return { status: "error", source: connection.source };
  } finally {
    await connection.close();
  }
}
