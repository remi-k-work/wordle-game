# 03: Convert the chart service, add the dependency seam, and unblock Node tests from the Worker binding

**What to build:** The chart service declares its shape from `make`; `layer` bakes the Worker Postgres client; `layerWithoutDependencies` exposes the SQL client. The chart end-to-end tests inject their Postgres container through `layerWithoutDependencies`. A test-time alias maps the Worker runtime binding to a stub so Node (vitest) can import the service module.

**Blocked by:** None (can start immediately). This ticket introduces the test-time alias that tickets 04 and 05 rely on.

**Status:** ready-for-agent

- [ ] Vitest resolves the Worker runtime binding via a stub alias, so Node tests can import the service module.
- [ ] The service is declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [ ] `layer` is fully wired (no SQL-client requirement); `layerWithoutDependencies` exposes the SQL client.
- [ ] The chart end-to-end tests provide their container through `layerWithoutDependencies` and pass.
- [ ] The `layerTest` behaviour is unchanged.
- [ ] Full gate passes: type-check, lint, format, complete suite, and build.
