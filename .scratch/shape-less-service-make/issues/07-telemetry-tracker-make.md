# 07: Convert the telemetry-tracker service onto the `make` form

**What to build:** The telemetry-tracker service, a pure constant, moves to `make: Effect.succeed({ ... } as const)` with `layer = Layer.effect(this, this.make)`.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [ ] Single `layer`; `layerTest` unchanged.
- [ ] Full gate passes.
