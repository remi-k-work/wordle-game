# 03: Migrate High Score and Game Settings machine suites to Machine Test Harness

**What to build:** Migrate the **High Score** and **Game Settings** machine test suites onto `withActor`, `makeEventSink`, and `makeCommandsStub`, removing local `testLayer` definitions, ad-hoc `Atom.writable` sinks, and module-level recording arrays.

**Blocked by:** 01: Create shared Machine Test Harness and migrate root machine suites

**Status:** resolved

- [x] **High Score** machine suite runs via `withActor` with its fake RPC client layer passed via `options.layer` and `makeEventSink` for modal/toast sinks
- [x] **Game Settings** machine suite runs via `withActor` and `makeCommandsStub`
- [x] Local `testLayer` definitions and module-level `.length = 0` arrays are removed
