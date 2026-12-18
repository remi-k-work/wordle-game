Status: implemented
Labels: ready-for-agent

# Spec: Test Overdrive Hacks and Game Data Through Real Actors at the RPC Seam

## Problem Statement

The Game Data and Overdrive Hacks machine test suites currently replace their Effect actors with synthetic stubs (or `hangLogic`) via `.provide({ actors: ... })`. Because those stubs bypass the real actor implementations, the tests never verify that:
- The Game Data loader reads the injected `Game Settings` language atom, passes the right language to `RpcGameClient`, or fails with `EmptySolutionsError` when `solutions` is empty or missing.
- The Game Data timeout triggers against a real hung RPC call under `TestClock`.
- The Overdrive Hacks actors (`EMP`, `Sonar`, and `Override` + `Override` audio) read the injected Word Challenge state atoms, run their real domain calculations, and invoke `RpcOverdriveHacksClient` with the expected payloads.

## Solution

Migrate both the Game Data and Overdrive Hacks machine test suites to execute their real actors against the existing `layerFake` RPC client seam (`RpcGameClient` and `RpcOverdriveHacksClient`), seeded `Atom` dependencies, and `TestClock`—matching the pattern already established in the Word Metadata machine tests.

## User Stories

1. As a developer maintaining the Game Data machine, I want the loading tests to run the real `onLoadingActor` against a fake `RpcGameClient`, so that I know the actor reads `settingsSolutionsLanguage`, handles `requestedLanguage` overrides, and calls `fetchSolutions`, `fetchDictionary`, and `fetchKeypad` concurrently.
2. As a developer maintaining the Game Data machine, I want the secret-word selection tests to run the real `selectSecretWordActor`, so that I know `Random.choice` and the `EmptySolutionsError` guard work end-to-end when the machine enters `selectingWord`.
3. As a developer maintaining the Game Data machine, I want a real-actor test where `fetchSolutions` returns an empty list, so that I verify `selectSecretWordActor` fails with `EmptySolutionsError` and transitions the machine to `failure`.
4. As a developer maintaining the Game Data machine, I want the load-timeout test to hang `RpcGameClient` with `Effect.never` and advance `TestClock` by the real `GAME_DATA_TIMEOUT_MS` duration, so that the timeout is exercised without overriding machine delays or stubbing `onLoadingActor`.
5. As a developer maintaining the Game Data machine, I want to retain a single-test `selectSecretWordActor` stub only for the word-selection retry-recovery test, so that retry re-entry from `failure` to `ready` remains covered even though the real `selectSecretWordActor` is deterministic over `context.solutions`.
6. As a developer maintaining the Overdrive Hacks machine, I want the EMP hack test to run the real `applyEmpHackActor` against seeded Word Challenge state atoms (`theSecretWord`, `wordleGuesses`, `keypad`), so that I know the actor reads those atoms and runs `calculateEmpTargets` before syncing blocked letters and charging the Run.
7. As a developer maintaining the Overdrive Hacks machine, I want a Sonar hack test that runs the real `applySonarHackActor` against seeded Word Challenge state atoms (`theSecretWord`, `wordleGuesses`, `settingsSolutionsLanguage`), so that I know Sonar vowel reveals and Run charging work end-to-end.
8. As a developer maintaining the Overdrive Hacks machine, I want the Override hack success and failure tests to run the real `applyOverrideHackActor` and `fetchOverrideAudioActor` against a fake `RpcOverdriveHacksClient`, so that I know the actor payloads, modal opening, audio enrichment, and Run charging/error-recovery behave correctly at the RPC seam.
9. As a developer maintaining the Overdrive Hacks machine, I want the in-flight affordability and concurrency guard tests to trigger an Override hack with `fetchOverride` returning `Effect.never`, so that `applyingOverrideHack` holds naturally at the RPC seam with zero `hangLogic` actor stubs in the main Overdrive Hacks suite.
10. As a developer maintaining the Overdrive Hacks machine, I want the dedicated hack-charging unit suite to remain focused on the machine's `Option.isSome` / `Option.isNone` charging rule, so that pure state-machine charging behavior stays isolated from EMP domain logic.

## Implementation Decisions

- **RPC test seam**: Both suites use the existing `layerFake` helper from the shared domain RPC test utilities to provide `RpcGameClient` and `RpcOverdriveHacksClient` layers to `withActor` via its `layer` option. No new seams or production abstractions are introduced.
- **Game Data actor execution**:
  - Happy-path loading, secret-word selection, `solutionsLanguageChanged` reload, and load failure/retry tests use the real `makeGameDataMachine(deps)` with no `.provide({ actors: ... })` overrides.
  - The hung-load timeout test uses the real `onLoadingActor` with `RpcGameClient` methods returning `Effect.never` and advances virtual time with `TestClock.adjust(GAME_DATA_TIMEOUT_MS)` instead of overriding `delays.gameDataTimeout`.
  - An additional test verifies that when `RpcGameClient.fetchSolutions` returns an empty array, the real `selectSecretWordActor` fails into `failure`.
  - Only the word-selection retry-recovery test keeps a local `selectSecretWordActor` override (`pickFailsOnce`), because the real actor has no RPC dependency and is deterministic over `context.solutions`.
- **Overdrive Hacks actor execution**:
  - The Overdrive Hacks test setup helper seeds `theSecretWord`, `keypad`, `wordleGuesses`, and `settingsSolutionsLanguage` atoms with valid Word Challenge defaults so real EMP, Sonar, and Override actors can execute without missing-input failures.
  - Completion and failure tests for EMP, Sonar, and Override (including Override audio fetch) run the real `makeOverdriveHacksMachine(deps)` with `layerFake(RpcOverdriveHacksClient, ...)` and no `.provide({ actors: ... })` overrides.
  - In-flight state-holding tests ("accepts a hack the run can afford" and "refuses a second hack while one is applying") request an Override hack while `RpcOverdriveHacksClient.fetchOverride` returns `Effect.never`, eliminating `hangLogic` from the main Overdrive Hacks suite.
- **Isolated charging unit tests**: The separate Overdrive Hacks charging test file remains untouched so it continues to isolate the machine's `onDone` charging rule (`Option.isSome` vs `Option.isNone`).
- **Production code & domain docs**: Zero production files, glossary entries, or ADRs are modified.

## Testing Decisions

- **Good test criteria**: Tests assert external machine state transitions, context snapshots, peer event dispatches, command calls, and RPC payloads/arguments rather than internal actor implementation details.
- **Modules tested**:
  - Game Data machine (`makeGameDataMachine`, `makeGameDataActors`, `makeGameDataActions`)
  - Overdrive Hacks machine (`makeOverdriveHacksMachine`, `makeOverdriveHacksActors`, `makeOverdriveHacksActions`)
- **Prior art**:
  - Word Metadata machine tests (`layerFake(RpcGameClient, ...)` passed into `withActor(..., { layer })`)
  - Word Challenge machine tests (`TestClock.adjust(...)` inside `it.effect` with `withActor`)

## Out of Scope

- Modifying production machine definitions, actors, actions, or RPC client/request schemas.
- Migrating the isolated Overdrive Hacks charging unit test file (`charging.test.ts`).
- Adding new `GLOSSARY.md` entries or ADRs.

## Further Notes

- In Overdrive Hacks, `applyEmpHackActor` and `applySonarHackActor` are synchronous domain computations that do not call `RpcOverdriveHacksClient`; `applyOverrideHackActor` and `fetchOverrideAudioActor` are the RPC-backed actors.
