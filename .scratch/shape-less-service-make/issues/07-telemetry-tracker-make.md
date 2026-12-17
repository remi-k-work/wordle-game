# 07: Convert the telemetry-tracker service onto the `make` form

**What to build:** The telemetry-tracker service, a pure constant, moves to `make: Effect.succeed({ ... } as const)` with `layer = Layer.effect(this, this.make)`.

**Blocked by:** None (can start immediately).

**Status:** completed

- [x] Declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [x] Single `layer`; `layerTest` unchanged.
- [x] Full gate passes.

## Comments

Implemented as the seventh change set of the rollout.

- `TelemetryTracker` is now shape-less (`Context.Service<TelemetryTracker>()("TelemetryTracker", { make: Effect.succeed({ ... } as const) })`), drops the inline shape type parameter, and relies on the already-annotated `Effect.fnUntraced` methods.
- `layer` is `Layer.effect(this, this.make)` with no `layerWithoutDependencies` (the construction has no dependencies); `layerTest` is unchanged.
- The module's multi-line rationale comments are trimmed to one-line comments.
- Existing tracker tests already drive `TelemetryTracker.layer`, so the real `make` construction is covered.
- Gate: type-check, lint, format, build, and the full suite (162 tests / 42 files) all pass.
