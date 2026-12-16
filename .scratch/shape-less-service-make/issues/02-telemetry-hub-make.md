# 02: Convert the telemetry hub and cover its scoped construction

**What to build:** The telemetry hub declares its shape from `make` and keeps a single `layer` (its construction has no dependency to hide). A test runs the real construction: events fan out to subscribers, and the bus shuts down when the layer's scope closes.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [ ] Keeps a single `layer`; no `layerWithoutDependencies` is added (it would be identical).
- [ ] A test drives the real `make` and asserts fan-out to a subscriber and shutdown on scope close.
- [ ] `layerTest` unchanged; full gate passes.
