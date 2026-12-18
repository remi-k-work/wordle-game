Status: implemented

# Unify Game Instance Integration Tests on `it.effect` and `TestClock`

## Problem Statement

The **Game Instance** integration tests and the **Word Challenge** machine's timed tests currently run on `it.live` with real wall-clock timers. Because waiting through production reveal and reject animation windows (`1500ms` and `4000ms`) would slow down the suite, `createGameState`, `makeWordChallengeState`, and `makeWordChallengeMachine` expose a test-only `wordChallengeDelays` / `delays` parameter on their production interfaces solely to shrink those windows to `10ms`–`25ms`. In addition, the **Game Instance** test harness builds one `ManagedRuntime` per file, wraps `RuntimeClient.runPromise` inside `Effect.promise`, and shares a single mutable **Game Instance** across all tests in a file—forcing tests to manually reset preconditions and dispose the runtime in `afterAll`.

## Solution

Run both the **Game Instance** integration tests and the **Word Challenge** machine's timed tests on `@effect/vitest`'s `it.effect` with `TestClock.adjust`, giving each test its own `Effect.scoped` **Game Instance** that shares `it.effect`'s `TestClock` and `AtomRegistry`. Remove the test-only `wordChallengeDelays` / `delays` seam from `createGameState`, `makeWordChallengeState`, and `makeWordChallengeMachine`, and drop `ManagedRuntime.runPromise` and `Effect.promise` from the integration harness so commands and atom waits execute directly as `Effect`s.

## User Stories

1. As a maintainer, I want each **Game Instance** integration test to construct a fresh scoped **Game Instance** inside `it.effect`, so that tests are isolated from one another and clean up automatically when the test scope closes without `afterAll`.
2. As a maintainer, I want `RuntimeAtom` inside the test **Game Instance** to share the test's `TestClock`, so that XState `after` delays inside **Word Challenge** (and any other Effect-backed actor) advance deterministically via `TestClock.adjust` without real wall-clock sleeps.
3. As a maintainer, I want `createGameState`, `makeWordChallengeState`, and `makeWordChallengeMachine` to have no `wordChallengeDelays` / `delays` parameter on their production interfaces, so that production modules carry no test-only timing seams.
4. As a maintainer, I want the **Word Challenge** machine unit tests for winning, losing, and recovering from a rejected guess to run on `it.effect` with `TestClock.adjust` against production delay constants, so that the real `1500ms` and `4000ms` durations are exercised deterministically.
5. As a maintainer, I want the integration harness to expose `run` and `wait` directly as `Effect`s instead of `ManagedRuntime.runPromise`, so that test files do not wrap commands in `Effect.promise` or copy-paste `run` / `wait` helpers.
6. As a maintainer, I want `waitForAtom` to run its `AtomWaitTimeout` guard on the live clock via `TestClock.withLive`, so that advancing virtual time past 5 seconds never falsely trips the guard and a genuinely stuck state still fails with a readable `AtomWaitTimeout`.
7. As a maintainer, I want persisted **Run** and **Game Settings** hydration tests to seed an isolated in-memory `KeyValueStore` per test and assert hydration and write-back without a file-level singleton runtime.
8. As a maintainer, I want `makeMainLayer` overrides (fake RPC clients, fresh `MetricRegistry`, in-memory `KeyValueStore`, isolated `AtomRegistry`, and shared `Clock`) to remain the only test seams for **Game Instance** integration tests, honoring ADR-0002 (no test-only statics on services).

## Implementation Decisions

- **Single composition-root seam**: Test **Game Instance** integration through the existing composition-root `MainLayerOverrides` seam (fake RPC clients, in-memory `KeyValueStore`, fresh `AtomRegistry`, fresh `MetricRegistry`) plus sharing `Clock.Clock` from `it.effect`'s environment so `RuntimeAtom` and the test body use the exact same `TestClock`.
- **Scoped per-test **Game Instance****: Refactor the integration harness factory into an `Effect.acquireRelease` scoped resource (`Effect<TestGame, never, Scope.Scope | Clock.Clock>`) that creates the `AtomRegistry`, in-memory `KeyValueStore`, `RuntimeAtom`, and `createGameState`, and disposes the registry on scope close.
- **Direct `Effect` command & wait surface**: Remove `RuntimeClient` / `ManagedRuntime.runPromise` from the integration harness. Expose `run` (running an `Effect` requiring `AtomRegistry` against the test's registry) and `wait` (waiting on an atom predicate bound to the test's registry) directly on the scoped test handle, removing the per-file `run` / `wait` wrappers and `TEST_TIMEOUT` constants.
- **Live-clock hung-state guard**: Inside `waitForAtom`, wrap the `5 seconds` `Effect.timeoutOrElse` guard with `TestClock.withLive` so virtual clock adjustments do not trigger `AtomWaitTimeout` while genuinely stuck states still fail promptly.
- **Remove test-only delay overrides**: Delete `wordChallengeDelays` from `createGameState` and `makeWordChallengeState`, and remove the `delays` override parameter from `makeWordChallengeMachine` so it always uses the production `WORD_CHALLENGE_DELAYS`.
- **Deterministic timed transitions**: Update the **Game Instance** scenarios (`run-lifecycle`, `cross-machine`, `game-data-flow`, `solutions-language`, `hydration`) and `word-challenge` machine tests to use `it.effect` and `TestClock.adjust` when crossing `revealing` and `rejected` timed transitions.

## Testing Decisions

- **Good test criteria**: Tests drive the **Game Instance** (or **Word Challenge** actor) through its public event/command and atom interfaces, advance virtual time explicitly with `TestClock.adjust` where timed transitions occur, and assert observable machine snapshots, context, and persisted KVS state—never reaching into internal machine actors or bypassing production timing constants.
- **Modules under test**:
  - The **Game Instance** composition root and cross-machine protocol (`cross-machine`, `game-data-flow`, `hydration`, `run-lifecycle`, `solutions-language` integration suites).
  - The **Word Challenge** machine (`word-challenge` unit suite).
- **Prior art**: Existing `@effect/vitest` + `TestClock` tests in the repo and `@xstate/effect`'s `TestClock` support for XState `after` delays.

## Out of Scope

- Consolidating the machine unit test `testLayer` / `GameCommandsShape` boilerplate across all feature machine suites (Candidate 2).
- Removing `.provide({ actions, actors })` overrides in `overdrive-hacks` / `game-data` unit tests (Candidate 3).
- Adding machine tests for `browseChartsMachine` or refactoring `machine-atoms.test.ts` (Candidate 4).
- Adding test-only statics to any Effect service class (prohibited by ADR-0002).

## Further Notes

- Check whether `secondTickAtom` in the **Word Challenge** state factory (which uses `setInterval` when `wordChallengePotentialScoreAtom` is read) is ever subscribed during integration tests; if any test reads `wordChallengePotentialScoreAtom`, ensure its finalizer cleans up cleanly on registry disposal.
