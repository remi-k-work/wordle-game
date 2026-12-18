# 02: Add scoped `makeTestGame` with shared `TestClock` and live-clock wait guard

**What to build:** The **Game Instance** integration harness exposes a scoped `makeTestGame` Effect (`Effect.acquireRelease`) that captures `Clock.Clock` from `it.effect`'s environment so `RuntimeAtom` shares the test's `TestClock`, exposes `run` and `wait` directly as `Effect`s without `ManagedRuntime.runPromise`, and guards `waitForAtom` with `TestClock.withLive`—alongside the existing `makeTestRuntime` so existing suites remain green.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `makeTestGame` builds an isolated `AtomRegistry`, in-memory `KeyValueStore`, fresh `MetricRegistry`, fake RPC layers, and `createGameState` inside an `Effect.acquireRelease` scope, disposing the registry on scope close
- [x] `RuntimeAtom` inside `makeTestGame` shares `it.effect`'s `Clock.Clock` (`TestClock`) so `TestClock.adjust` drives machine `after` delays
- [x] `TestGame` exposes `run` and `wait` directly as `Effect`s without `ManagedRuntime.runPromise` or `Effect.promise`
- [x] `waitForAtom` runs its `AtomWaitTimeout` guard under `TestClock.withLive` so virtual clock adjustments do not falsely trigger timeouts
- [x] Existing `makeTestRuntime` callers remain green
