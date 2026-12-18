# 03: Migrate hydration, game-data-flow, and cross-machine tests to `makeTestGame`

**What to build:** The **Game Instance** hydration, game-data flow, and cross-machine protocol integration suites run each test in its own isolated `it.effect` + `Effect.scoped` **Game Instance** via `makeTestGame`, removing `afterAll`, `Effect.promise`, `TEST_TIMEOUT`, and per-file `run` / `wait` wrappers.

**Blocked by:** 02: Add scoped `makeTestGame` with shared `TestClock` and live-clock wait guard

**Status:** resolved

- [x] Hydration tests seed an isolated `KeyValueStore` per test via `makeTestGame({ persisted })` and run on `it.effect`
- [x] Game-data flow and cross-machine protocol tests each create a fresh scoped **Game Instance** per test via `it.effect`
- [x] All `afterAll`, `Effect.promise`, `TEST_TIMEOUT`, and per-file `run` / `wait` wrappers are removed from these three suites
- [x] All three suites pass with `npm test`
