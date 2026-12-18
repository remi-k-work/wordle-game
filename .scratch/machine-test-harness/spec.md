# Machine Test Harness

Status: implemented

## Problem Statement

Ten XState machine test suites across the codebase repeat the same boilerplate: assembling a layer of `AtomRegistry`, `TelemetryTracker`, and a fresh metrics registry; wrapping every test body in `Effect.scoped`, `createEffectActor`, and `Effect.provide`; importing `sendAndAwait` and `waitFor` separately; defining inline never-settling actor logic; duplicating `Atom.writable` event sinks; duplicating `GameCommandsShape` recording stubs; and declaring module-level mutable arrays that must be manually cleared with `.length = 0` inside individual tests. This repetition obscures test intent, risks cross-test state leakage if a reset is forgotten, and forces every new machine test to copy-paste Effect and XState wiring.

## Solution

Introduce a single, deep **Machine Test Harness** shared by all machine test suites, paired with a feature-scoped game-commands stub factory and a per-test factory for **Overdrive Hack** machine dependencies. Every machine test runs through one ergonomic `withActor` entry point that owns actor scoping, layer provision, and interaction helpers (`send`, `waitFor`, `snapshot`, `actor`), while per-test factories (`makeEventSink`, `hangLogic`, `makeCommandsStub`, `makeOverdriveHacksDeps`) eliminate shared mutable arrays and repeated stub objects.

## User Stories

1. As a developer writing a machine unit test, I want a single `withActor` helper that scopes the actor and provides the base test layer, so that I do not repeat `Effect.scoped`, `createEffectActor`, and `Effect.provide` in every test.
2. As a developer writing a machine unit test, I want `withActor` to pass `{ actor, send, waitFor, snapshot }` to my test body, so that I can drive and assert on machine state without importing `sendAndAwait` and `waitFor` separately.
3. As a developer testing a machine that still needs raw actor access (such as synchronous `actor.send` or custom actor inspection), I want `actor` exposed on the `withActor` handle, so that I am never blocked by the wrapper.
4. As a developer testing a machine that depends on external RPC clients or custom service fakes, I want to pass an optional `layer` to `withActor`, so that custom service layers merge cleanly onto the base machine test layer.
5. As a developer testing a machine that emits events to peer machines (such as **Run**, **Word Challenge**, **Overdrive Hack**, **High Score**, or modal/toast sinks), I want a per-test `makeEventSink` factory returning `{ atom, events }`, so that recorded events are isolated to each test without module-level arrays or `.length = 0` resets.
6. As a developer testing timeout, cancellation, or loading states, I want a shared `hangLogic` helper representing never-settling actor logic, so that I do not redefine `createEffectLogic(() => Effect.never)` across five suites.
7. As a developer testing game-feature machines (**Run**, **Word Challenge**, **Game Settings**, game data), I want a per-test `makeCommandsStub` factory returning `{ commands, calls }`, so that `GameCommandsShape` recording and no-op stubs are never duplicated across suites.
8. As a developer testing the **Overdrive Hack** machine and its charging logic, I want a per-test dependency factory backed by `makeEventSink`, so that shared test dependencies do not leak state between tests.
9. As a developer maintaining the `Atom` projection layer tests, I want the `machine-atoms` test suite to remain independent of the actor harness, so that it continues testing `AtomRegistry` and `KeyValueStore` projection directly without artificial coupling.
10. As a developer reviewing test suites across features, I want all ten machine test suites to follow one consistent, idiomatic `@effect/vitest` + `@xstate/effect` pattern without introducing any test-only seams in production code.

## Implementation Decisions

- **Shared Machine Test Harness**: Create a root-level test harness module usable by all ten machine test suites across game, **High Score**, **Overdrive Hack**, **Game Settings**, alert, and modal machines.
  - Export a base `machineTestLayer` merging `AtomRegistry.layer`, `TelemetryTracker.layer`, and a fresh metrics registry per test.
  - Export `withActor(machine, body, options?)` as the primary deep entry point. It creates a scoped actor via `createEffectActor`, provides `machineTestLayer` (merged with `options.layer` when supplied), and invokes `body` with `{ actor, send, waitFor, snapshot }` where `send` wraps `sendAndAwait(actor, event)`, `waitFor` wraps `waitFor(actor, predicate)`, and `snapshot` returns `actor.getSnapshot()`.
  - Export `makeEventSink<E>()` returning `{ atom, events }` backed by a write-only `Atom.writable` that appends each dispatched event to a fresh local `events` array.
  - Export `hangLogic` as a shared `createEffectLogic` instance returning `Effect.never`.
- **Game-feature commands stub**: Create a game-scoped test stub helper exporting `makeCommandsStub()`, returning `{ commands, calls }` implementing `GameCommandsShape` with per-test call recording.
- **Overdrive Hack test dependencies**: Convert the shared **Overdrive Hack** test dependency module from module-level `Atom.writable` stubs into a `makeOverdriveHacksDeps()` factory using `makeEventSink`.
- **Suite migration**: Migrate all ten machine test suites to use `withActor`, `makeEventSink`, `hangLogic`, `makeCommandsStub`, and `makeOverdriveHacksDeps` as applicable, removing all module-level mutable recording arrays, `.length = 0` resets, duplicate `testLayer` definitions, and duplicate `hang` / `Atom.writable` / `GameCommandsShape` stubs.
- **Zero production changes**: Keep all changes strictly within test files and test helpers; introduce no test-only production parameters or service statics (respecting ADR-0002).
- **Separation of concerns**: Keep the `machine-atoms` test suite separate from the Machine Test Harness, as it tests the `Atom` projection boundary (`AtomRegistry` + `KeyValueStore` + `createMachineState`) rather than XState machine actors.

## Testing Decisions

- **Testing seams**: Test each XState machine at its existing `@xstate/effect` actor boundary (`createEffectActor` wrapped by `withActor`), injecting only the machine's declared dependencies (event sink atoms, command stubs, actor logic overrides, or service fake layers). No new seams are introduced.
- **Good test criteria**: Tests assert observable machine snapshots, emitted peer events, and recorded command/service calls through public machine events rather than internal actor state or implementation details.
- **Modules under test**: All ten machine test suites (`game-data`, `run-session`, `word-challenge`, `word-meta`, `high-score`, `overdrive-hacks/charging`, `overdrive-hacks/index`, `game-settings`, `alert`, `modal`).
- **Verification**: Full type-checking and the full Vitest suite must pass after migration with zero skipped or relaxed assertions.
- **Prior art**: Follows the Effect-first `it.effect` + `TestClock` pattern established in the **Game Instance** integration harness and **Word Challenge** timed tests.

## Out of Scope

- Modifying production machine definitions, state factories, or service layers.
- Migrating `machine-atoms` tests onto `withActor`.
- Migrating non-machine unit or e2e test suites (domain, RPC, charts, telemetry, services, **Game Instance** integration tests).
- Changing `GLOSSARY.md` or creating new ADRs.

## Further Notes

- The **Game Instance** integration test harness already handles full **Game Instance** multi-machine integration tests; this spec covers single-machine unit test suites.
