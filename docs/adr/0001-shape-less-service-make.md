# Shape-less service declarations via the `make` form

Every Effect service in this repo is declared shape-less — `class X extends Context.Service<X>()("X", { make })`, with no named `XShape` interface — and `make` returns a plain object literal ending in `as const`. This follows the official [`Context.Service` "Defining Services" guide](https://effect.website/docs/v4/requirements-management/layers.md): the service shape has a single source of truth (the constructor) instead of a hand-maintained interface that can drift from it. `src/services/word-enrichment.server.ts` is the reference implementation.

## Considered Options

- **Explicit `Context.Service<Self, Shape>()` with a named `XShape` interface** — the repo's previous style, and the style shown in `node_modules/effect/AGENTS.md`. Dropped for consistency: it duplicates the surface (interface plus implementation) and gives up the "the constructor _is_ the shape" property. Its one real advantage is free contextual typing for method parameters; the shape-less form pays for that by annotating each parameter inline.
- **A `layerWithoutDependencies` static on every service** — dropped. It only carries information when `layer` provides a dependency away. For a service whose `make` has no requirements (`R = never`) it is identical to `layer`, so exposing it would claim a seam that does not exist.
- **Leaving the SQL services' `layer` requiring `SqlClient`** — dropped in favour of the pair: `layer` bakes `PgLive` and `layerWithoutDependencies` exposes `SqlClient`, so tests and e2e can inject a different database client through the documented seam.

## Consequences

- The SQL service modules now import `PgLive`, which imports `cloudflare:workers`. Vitest runs on Node and cannot resolve that specifier, so `vitest.config.mjs` aliases `cloudflare:workers` to a stub; tests exercise real construction through `layerWithoutDependencies` (with an injected client) and never build the `PgLive`-baking `layer`.
- `as const` is what keeps the inferred service surface `readonly`.
- Service modules must avoid importing worker-only bindings unless the vitest alias covers them.
