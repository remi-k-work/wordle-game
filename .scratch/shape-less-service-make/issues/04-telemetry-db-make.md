# 04: Convert the telemetry DB service to the dependency-seam pair

**What to build:** The telemetry DB service declares its shape from `make`; `layer` bakes the Worker Postgres client; `layerWithoutDependencies` exposes the SQL client. The telemetry RPC handler no longer re-supplies the Postgres client for it.

**Blocked by:** 03 (needs the test-time alias that ticket introduces).

**Status:** ready-for-agent

- [ ] Declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [ ] `layer` bakes the Postgres client; `layerWithoutDependencies` exposes the SQL client.
- [ ] The telemetry RPC handler drops the now-redundant client provide and its tests still pass.
- [ ] `layerTest` unchanged; full gate passes.
