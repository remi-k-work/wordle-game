# 03: Convert the chart service, add the dependency seam, and unblock Node tests from the Worker binding

**What to build:** The chart service declares its shape from `make`; `layer` bakes the Worker Postgres client; `layerWithoutDependencies` exposes the SQL client. The chart end-to-end tests inject their Postgres container through `layerWithoutDependencies`. A test-time alias maps the Worker runtime binding to a stub so Node (vitest) can import the service module.

**Blocked by:** None (can start immediately). This ticket introduces the test-time alias that tickets 04 and 05 rely on.

**Status:** completed

- [x] Vitest resolves the Worker runtime binding via a stub alias, so Node tests can import the service module.
- [x] The service is declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [x] `layer` is fully wired (no SQL-client requirement); `layerWithoutDependencies` exposes the SQL client.
- [x] The chart end-to-end tests provide their container through `layerWithoutDependencies` and pass.
- [x] The `layerTest` behaviour is unchanged.
- [x] Full gate passes: type-check, lint, format, complete suite, and build.

## Comments

Implemented as the third change set of the rollout.

- `ChartsDB` is now shape-less (`Context.Service<ChartsDB>()("ChartsDB", { make })`), returns its methods `as const`, keeps inline parameter annotations and one-line comments, and drops the hand-written `ChartsDBShape` interface.
- The query factories bind their row-codec generic on the inner call, and the frequency/leaderboard queries pin `ReadonlyArray` returns, so the inferred surface keeps the exact domain types `ChartsDBShape` declared (no `any[]` or mutable-array leakage).
- `layer` is `Layer.effect(this, this.make).pipe(Layer.provide(PgLive))` (no SQL-client requirement); `layerWithoutDependencies` is `Layer.effect(this, this.make)` exposing `SqlClient.SqlClient`; `layerTest` accepts `Partial<ChartsDB["Service"]>` and behaves as before.
- `vitest.config.mjs` aliases `cloudflare:workers` to a new stub (`src/lib/__tests__/cloudflare-workers-stub.ts`) whose `env.HYPERDRIVE` getter throws if a Node test ever builds the worker-wired layer.
- `guess-distribution.e2e.test.ts` builds its `ChartsDBLive` layer from `ChartsDB.layerWithoutDependencies` over the test container, so the real `make` runs end to end.
- Gate: type-check, lint, format, build, and the full suite (157 tests / 40 files) all pass.
