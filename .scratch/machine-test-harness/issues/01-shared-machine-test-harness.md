# 01: Create shared Machine Test Harness and migrate root machine suites

**What to build:** Introduce a shared Machine Test Harness (`machineTestLayer`, `withActor`, `makeEventSink`, `hangLogic`) and a game-scoped `makeCommandsStub` factory, and prove them end-to-end by migrating the alert and modal machine test suites.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `machineTestLayer` merges `AtomRegistry.layer`, `TelemetryTracker.layer`, and a fresh metrics registry
- [x] `withActor(machine, body, options?)` wraps `Effect.scoped`, `createEffectActor`, and `Effect.provide` (merging optional `options.layer` with `machineTestLayer`), passing `{ actor, send, waitFor, snapshot }` to `body`
- [x] `makeEventSink<E>()` returns `{ atom, events }` backed by a write-only `Atom.writable` recording dispatched events into a per-test array
- [x] `hangLogic` exports a shared `createEffectLogic` returning `Effect.never`
- [x] `makeCommandsStub()` returns `{ commands, calls }` implementing `GameCommandsShape` with per-test call recording
- [x] Alert and modal machine test suites run via `withActor` and `hangLogic` with no local `testLayer` or inline `Effect.never` actors
