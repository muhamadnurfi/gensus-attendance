# 0001 — Standard Postgres Driver (`pg`) with Cloudflare Hyperdrive Seam

We connect to Neon PostgreSQL from Cloudflare Workers using Drizzle ORM's `drizzle-orm/node-postgres` (`pg`) driver routed through Cloudflare Hyperdrive (available on the Workers Free plan) in deployed Worker environments, falling back to `DATABASE_URL` in local development/Node runtimes and PGLite in Vitest integration tests.

## Considered Options

- **`drizzle-orm/neon-http`:** Rejected because stateless HTTP does not support SQL interactive transactions (`db.transaction()`), which are required by Better Auth and atomic multi-step mutations (such as Session creation initializing `session_participants`, `attendance`, and `audit_logs`).
- **`drizzle-orm/neon-serverless` (WebSocket Pool):** Supports transactions, but couples the database adapter to Neon's proprietary WebSocket proxy and requires opening fresh WebSocket connections per Worker request.

## Consequences

- Zero lock-in to Neon-specific client drivers; migrating to any standard PostgreSQL provider only requires changing the connection string.
- Database connections are instantiated per request inside `createDb(env)` (never as top-level global singletons) to respect Cloudflare Workers isolate I/O boundaries.
- Schema migrations (`drizzle-kit migrate`) always run against the direct non-pooled `DATABASE_URL_DIRECT` endpoint.
