# 04: Convert the telemetry DB service to the dependency-seam pair

**What to build:** The telemetry DB service declares its shape from `make`; `layer` bakes the Worker Postgres client; `layerWithoutDependencies` exposes the SQL client. The telemetry RPC handler no longer re-supplies the Postgres client for it.

**Blocked by:** 03 (needs the test-time alias that ticket introduces).

**Status:** completed

- [x] Declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [x] `layer` bakes the Postgres client; `layerWithoutDependencies` exposes the SQL client.
- [x] The telemetry RPC handler drops the now-redundant client provide and its tests still pass.
- [x] `layerTest` unchanged; full gate passes.

## Comments

Implemented as the fourth change set of the rollout.

- `TelemetryDB` is now shape-less (`Context.Service<TelemetryDB>()("TelemetryDB", { make })`), returns its methods `as const`, keeps inline parameter annotations and one-line comments, and drops the inline shape type parameter.
- `layer` is `Layer.effect(this, this.make).pipe(Layer.provide(PgLive))` (no SQL-client requirement); `layerWithoutDependencies` is `Layer.effect(this, this.make)` exposing `SqlClient.SqlClient`; `layerTest` is unchanged.
- The telemetry RPC handler provides only the merged `TelemetryDB.layer` and `ChartsDB.layer` (both bake `PgLive`), dropping the redundant `Layer.provide(PgLive)` and its import.
- New `telemetry-db.e2e.test.ts` drives the real `make` through `layerWithoutDependencies` over the test container, writing one row through each method and reading it back.
- Gate: type-check, lint, format, build, and the full suite (158 tests / 41 files) all pass.
