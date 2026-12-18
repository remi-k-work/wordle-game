# Spec: Test `browseChartsMachine` and `Run` KVS hydration through their real interfaces

Status: implemented

## Problem Statement

Two machine-testing gaps remain in the codebase:

1. The `browseCharts` machine has no behavioral test suite at all — only its URL parameter decoder is tested, leaving URL synchronization, language-change debouncing, timer resets, and debounce cancellation unverified.
2. The persisted machine-atom hydration test couples itself to the real **Run** machine by constructing dummy command objects, dummy peer atoms, `.provide({ actions: ... })` stubs, and a hand-rolled in-memory `KeyValueStore` — even though real **Run** and **Game Settings** hydration is already verified end-to-end through the **Game Instance** composition root.

## Solution

1. Add a behavioral test suite for the `browseCharts` machine using the shared machine test harness and Effect's `TestClock`, exercising its real event and `navigate` callback interface with zero action overrides or wall-clock waits.
2. Decouple the generic persisted machine-atom hydration test from the **Run** machine by replacing the mocked **Run** machine and hand-rolled memory store with a minimal local `setupEffect` machine and Effect's built-in `KeyValueStore.layerMemory`, keeping real **Run** and **Game Settings** hydration at the **Game Instance** composition-root seam.

## User Stories

1. As a maintainer, I want the `browseCharts` machine's `urlSynced` handling verified, so that I know incoming URL state updates the solutions language and stores the navigation callback while remaining idle.
2. As a maintainer, I want the `browseCharts` machine's `solutionsLanguageChanged` debounce verified with virtual time, so that I know navigation to the **High Score** route fires only after the debounce window elapses without blocking the test runner.
3. As a maintainer, I want rapid `solutionsLanguageChanged` events verified to reset the debounce timer, so that only the latest solutions language triggers a single navigation.
4. As a maintainer, I want `urlSynced` during `debouncing` verified to cancel any pending navigation, so that external URL updates cannot be overwritten by a stale debounced navigation.
5. As a maintainer, I want the generic persisted machine-atom hydration test to use a minimal local `setupEffect` machine instead of a stubbed **Run** machine, so that changes to **Run** commands or peer atoms never break unrelated atom-wiring tests.
6. As a maintainer, I want the generic persisted machine-atom hydration test to use Effect's built-in `KeyValueStore.layerMemory`, so that the test suite does not maintain duplicate in-memory store boilerplate.
7. As a maintainer, I want real **Run** and **Game Settings** KVS hydration to remain tested through the **Game Instance** composition root, so that real serialization, hydration, and snapshot mirroring stay verified end-to-end.

## Implementation Decisions

- **Seams**:
  - `browseCharts` machine: tested at the machine actor boundary via `withActor` from the shared machine test harness, passing a spy `navigate` callback inside `urlSynced` and controlling time via `TestClock` from `"effect/testing"`. No `.provide(...)` overrides are used.
  - Generic machine-atom hydration: tested at the `Atom.kvs` + `createActorAtoms` + `createMachineState` wiring seam using a minimal local `setupEffect` machine (schema-validated context/input, no external commands or peer atoms) and `KeyValueStore.layerMemory` from `"effect/persistence"`, with a deterministic queued `AtomRegistry` to verify synchronous first-read hydration and snapshot mirroring.
  - Real **Run** and **Game Settings** KVS hydration: stays at the **Game Instance** composition-root seam via `makeTestGame({ persisted })`; the existing test harness store helper is left untouched.
- **No production changes**: Zero production modules, domain schemas, `GLOSSARY.md` entries, or ADRs are modified.

## Testing Decisions

- Tests assert external behavior only (machine state transitions, context values, `navigate` spy calls/arguments, hydrated atom values, and persisted schema-store contents) rather than internal implementation details.
- Modules under test:
  - `browseCharts` machine (`urlSynced`, `solutionsLanguageChanged`, debounce delay, timer reset, cancellation)
  - Generic machine-atom KVS hydration & snapshot mirroring (`createActorAtoms` + `createMachineState` + `Atom.kvs` + `KeyValueStore.layerMemory`)
- Prior art:
  - `withActor` + `TestClock` tests in the `wordMeta` and `gameData` machine test suites
  - Deterministic queued-registry hydration test in `machine-atoms` and composition-root hydration test in `state/__tests__/hydration.test.ts`

## Out of Scope

- Refactoring `makeMemoryKeyValueStore` in the **Game Instance** test harness (`state/__tests__/harness.ts`)
- Adding new React component or hook tests for `useBrowseCharts`
- Modifying any production machine, atom factory, or `KeyValueStore` adapter

## Further Notes

- In Effect v4, `TestClock` is imported from `"effect/testing"` and `KeyValueStore` is imported from `"effect/persistence"`.
