# 08: Convert the test-ref services and the Postgres container helper

**What to build:** The two test-ref services move to `make: Ref.make(...)`; the Postgres container helper moves to `make: Effect.acquireRelease(...)` and keeps the client layer it exposes to the end-to-end tests.

**Blocked by:** 04, 05 (the test-ref services live in the same modules as the two DB services).

**Status:** completed

- [x] Both test-ref services are declared shape-less with `make` (the shape is a `Ref`, so no `as const`).
- [x] The container helper uses `make: Effect.acquireRelease(...)`, keeps its client layer, and the Docker end-to-end tests pass.
- [x] Full gate passes.

## Comments

Implemented as the eighth and final change set of the rollout.

- `TelemetryDBTestRef` and `HighScoreDBTestRef` are now shape-less (`Context.Service<Self>()(id, { make: Ref.make(...) })`) with `layer = Layer.effect(this, this.make)`; their shape is a `Ref`, so no `as const`.
- `PgContainer` is now shape-less with `make: Effect.acquireRelease(...)` mapping the acquired container to `{ getConnectionUri: ... } as const`; its `layer` is `Layer.effect(this, this.make)` and `ClientLive` is unchanged.
- Comments in the touched modules are trimmed to one-liners.
- The existing `layerTest` suites exercise both test-ref constructions, and the Docker e2e suites exercise the rewritten container helper.
- Gate: type-check, lint, format, build, and the full suite (162 tests / 42 files) all pass.
