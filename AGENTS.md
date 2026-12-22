# GENSUS Attendance System — Agent Instructions

- **Domain features & business rules:** Read [docs/PRD.md](./docs/PRD.md) and [GLOSSARY.md](./GLOSSARY.md) before designing or changing domain behavior (skip for minor local bugfixes or pure styling). Never alter or drop PRD business logic without explicit user approval.
- **Architecture & UI references (on demand):** Read [docs/adr/](./docs/adr/) for DB/auth/runtime decisions; read [DESIGN.md](./DESIGN.md) when building or modifying UI/styling; read [src/modules/README.md](./src/modules/README.md) before adding or importing a deep module under `src/modules/`.
- **Verification:** Run `npm run check` (Biome + TypeScript + `dependency-cruiser` + Vitest) before finishing any code task. On Windows, run Playwright E2E via Node.js (`npm run test:e2e` / `npx playwright test`), never inside Bun.
- **Production safety:** Never run seeds, resets, automated tests, or unapproved migrations against production Neon (`gensus-prod`).
- **Context efficiency:** Use Context7 only for external library APIs not already patterned in `src/` (pass the version from `package.json`, one topic per query). For targeted edits, search and read files directly; use selective Repomix presets (`npm run repomix:arch` / `npm run repomix:ui` / `--include` + `--compress`) only for cross-module surveys, never full-repo dumps.
