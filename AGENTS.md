# GENSUS Attendance System — Agent Instructions

- Read [docs/PRD.md](./docs/PRD.md) and [GLOSSARY.md](./GLOSSARY.md) before designing or modifying domain features. Never alter or drop PRD business logic without explicit user approval.
- Respect architectural decisions in [docs/adr/](./docs/adr/).
- Domain modules are **deep modules**: see [src/modules/README.md](./src/modules/README.md) before adding or importing one. Run `bun run check` (Biome + TypeScript + `dependency-cruiser` boundary check + Vitest) before finishing any task.
- Never run seeds, resets, or automated tests against the production Neon database (`gensus-prod`).
- On Windows, run Playwright E2E tests via Node.js (`npm run test:e2e` / `npx playwright test`) rather than directly inside the Bun runtime.
