# 02: Migrate game-feature machine suites to Machine Test Harness

**What to build:** Migrate the `game-data`, `run-session`, **Word Challenge**, and `word-meta` machine test suites onto `withActor`, `makeEventSink`, `hangLogic`, and `makeCommandsStub`, eliminating local `testLayer` definitions, `hang` stubs, and module-level mutable recording arrays.

**Blocked by:** 01: Create shared Machine Test Harness and migrate root machine suites

**Status:** resolved

- [x] `game-data`, `run-session`, **Word Challenge**, and `word-meta` machine suites all use `withActor`
- [x] All module-level mutable recording arrays and `.length = 0` resets are removed in favor of per-test `makeEventSink` and `makeCommandsStub` (or per-test local arrays)
- [x] All duplicate `testLayer` and `hang` definitions are removed
- [x] Timed **Word Challenge** tests continue using `TestClock.adjust` without regressions
