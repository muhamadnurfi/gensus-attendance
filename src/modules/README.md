# Domain Modules (`src/modules/`)

Each immediate folder under `src/modules/` is a **deep module**: substantial domain behaviour behind a small public interface.

```text
src/modules/
  <name>/
    index.ts        # Public entry point (or server.ts / types.ts)
    lib/            # Private implementation — never import from outside
    tests/          # Tests that import ONLY through the root entry points
```

## Rules (enforced by `bun run lint:boundaries` / `npm run lint:boundaries`)

1. **Entry-point boundary:** External code (`src/routes/`, `src/components/`, or another module) may import only a module's root files, never anything inside subfolders (`lib/`, `tests/`, etc.).
2. **Intra-package freedom:** Files inside `<name>/lib/` may import each other freely.
3. **Tests through entry points:** Files under `<name>/tests/` may import only public entry points and their own `tests/` fixtures — never `<name>/lib/` internals.
4. **No circular dependencies:** Dependency cycles are forbidden across `src/`.

Avoid giant barrel `index.ts` files that re-export an entire subtree. Prefer one or two small, purposeful root entry points (`server.ts`, `types.ts`, or `index.ts`) and keep implementation private inside `lib/`.
