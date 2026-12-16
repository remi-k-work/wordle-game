# 05: Convert the high-score DB service and simplify the composition root

**What to build:** The high-score DB service declares its shape from `make`; `layer` bakes the Worker Postgres client; `layerWithoutDependencies` exposes the SQL client. The composition root and the high-score RPC handler drop their redundant client provide.

**Blocked by:** 03 (needs the test-time alias that ticket introduces).

**Status:** ready-for-agent

- [ ] Declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [ ] `layer` bakes the Postgres client; `layerWithoutDependencies` exposes the SQL client.
- [ ] The composition root and the high-score RPC handler drop the redundant client provide and still build.
- [ ] `layerTest` unchanged; full gate passes, including build.
