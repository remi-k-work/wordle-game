# 05: Convert the high-score DB service and simplify the composition root

**What to build:** The high-score DB service declares its shape from `make`; `layer` bakes the Worker Postgres client; `layerWithoutDependencies` exposes the SQL client. The composition root and the high-score RPC handler drop their redundant client provide.

**Blocked by:** 03 (needs the test-time alias that ticket introduces).

**Status:** completed

- [x] Declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [x] `layer` bakes the Postgres client; `layerWithoutDependencies` exposes the SQL client.
- [x] The composition root and the high-score RPC handler drop the redundant client provide and still build.
- [x] `layerTest` unchanged; full gate passes, including build.

## Comments

Implemented as the fifth change set of the rollout.

- `HighScoreDB` is now shape-less (`Context.Service<HighScoreDB>()("HighScoreDB", { make })`), returns its methods `as const`, keeps inline parameter annotations and one-line comments, and drops the inline shape type parameter.
- `layer` is `Layer.effect(this, this.make).pipe(Layer.provide(PgLive))` (no SQL-client requirement); `layerWithoutDependencies` is `Layer.effect(this, this.make)` exposing `SqlClient.SqlClient`; `layerTest` is unchanged.
- `runtime.server.ts` and `high-score/rpc/handlers.server.ts` drop their `Layer.provide(PgLive)` and `PgLive` import (the service layer now bakes it).
- New `high-score-db.e2e.test.ts` drives the real `make` through `layerWithoutDependencies` over the test container: top-10 ordering and language filter, a qualifying insert returning its id, and a non-qualifying full-board submission returning none without writing.
- Gate: type-check, lint, format, build, and the full suite (161 tests / 42 files) all pass.
