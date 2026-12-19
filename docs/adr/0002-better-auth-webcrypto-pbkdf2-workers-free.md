# 0002 — Better Auth Email/Username + Password with WebCrypto PBKDF2 on Workers Free Tier

We implement authentication per Master PRD v2.0 (Email or Username + Password, Admin-managed Committee credentials, no public Admin registration) using Better Auth with a custom password hasher backed by the native Web Crypto API (`crypto.subtle` PBKDF2-HMAC-SHA-256) capped at `100_000` iterations and stored with a versioned format (`pbkdf2_sha256$100000$<salt>$<hash>`).

## Considered Options

- **Better Auth default `scrypt`:** Rejected on Cloudflare Workers Free tier because pure-JS/Node `scrypt` consumes ~50–100 ms CPU time and triggers `Error 1102: Worker exceeded CPU time limit` (Free tier cap is 10 ms CPU/request).
- **Google OAuth only:** Rejected as the sole method because Google Identity is not self-hosted/open-source and Master PRD v2.0 explicitly specifies Email/Username + Password login and Admin credential management for Committee accounts.

## Consequences

- `workerd` in production enforces a hard ceiling of `100_000` iterations for WebCrypto PBKDF2 (even when local emulators allow higher counts); this constant must never exceed `100_000` while deployed on Workers Free tier.
- Because hashes are prefixed with algorithm and iteration metadata, password hashing can be transparently upgraded to `scrypt` or `argon2` on login if the deployment later moves to Workers Paid or a dedicated server.
- Better Auth tables are prefixed with `auth_` (`auth_users`, `auth_sessions`, `auth_accounts`, `auth_verifications`) so they never collide with the GENSUS domain `sessions` table.
