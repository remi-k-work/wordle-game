Status: ready-for-agent

# Test Feature Machines Through Their Real Interface

## Problem Statement

Six state machine test suites currently call `.provide({ actions: ... })` to stub out or replace the machine's real action implementations. Because those tests bypass the machine's `actions` module, they do not verify that the machine's transitions wire into the injected dependency contracts (`commands`, peer send atoms, result atoms, and `TelemetryTracker`). A regression in an action implementation or its parameter mapping would pass the machine's unit tests undetected.

## Solution

Remove every `.provide({ actions: ... })` override across the six machine test suites so each machine is tested through its real public interface (its factory `deps` and Effect `Layer` requirements), matching the existing `high-score` machine tests. Observable side effects are asserted through recording atoms/commands passed in `deps`, while `TelemetryTracker.layerTest` and `AtomRegistry.layer` satisfy Effect service requirements.

## User Stories

1. As a maintainer, I want the **Game Settings** machine tests to exercise the real `onSolutionsLanguageToggled` action through an injected `commands` dependency, so that breaking the command call fails the test.
2. As a maintainer, I want the **Run** session machine tests to exercise the real `clearFinishedRun`, `saveFinishedRun`, `onRunFinished`, `trackStartedNewRun`, `trackForfeitedRun`, `requestNextWord`, `endPuzzle`, and `forfeitRun` actions, so that **Run** result persistence, **High Score** notification, telemetry calls, and command fan-outs are verified together with state transitions.
3. As a maintainer, I want the **Word Challenge** machine tests to exercise the real `trackInvalidGuessSubmitted`, `trackValidGuessSubmitted`, `trackWordWon`, `onWordWon`, `trackWordLost`, and `onWordLost` actions, so that winning/losing a **Word Challenge** is verified to notify the **Run** session with the computed score.
4. As a maintainer, I want the **Overdrive Hack** machine tests to exercise the real `syncBlockedLetters`, `chargeHack`, `onOverrideHackApplied`, and `logHackFailure` actions through injected send atoms, so that **Overdrive Hack** side effects against **Word Challenge**, **Run** session, and modal state are verified directly.
5. As a maintainer, I want the `game-data` machine tests to exercise the real `onGameDataLoaded`, `onSecretWordSelected`, and `onGameDataFailed` actions through injected `commands`, so that loading dictionaries and publishing secret words are verified through the real command seam.
6. As a maintainer, I want the `alert` machine tests to run without `.provide({ actions })`, so that its real `logFailure` action executes when a confirmation callback fails.
7. As a maintainer, I want tests that intentionally hold an actor in-flight or fast-forward a long machine timeout to continue using `.provide({ actors })` / `.provide({ delays })` only for those timing and failure-injection cases, so that tests remain fast and deterministic without standing up full RPC layers.
8. As a maintainer, I want all existing dedicated machine files (`setup`, `actions`, `actors`, `guards`, `helpers`, `models`, `constants`) and `GameCommandsProvider` to remain unchanged, so that the codebase keeps its current modular readability.

## Implementation Decisions

- **Real machine interface as the test seam**: All six machine test suites (`game-settings`, `run-session`, `word-challenge`, `overdrive-hacks`, `game-data`, and `alert`) construct and run the real machine produced by its factory (or exported machine) without `.provide({ actions })`.
- **Observing side effects via injected `deps`**:
  - Cross-machine fan-outs in `game-settings`, `run-session`, and `game-data` are observed by supplying recording `commands` implementations in `deps`.
  - Atom writes in `run-session`, `word-challenge`, and `overdrive-hacks` (`runResult`, `highScoreSend`, `runSessionSend`, `wordChallengeSend`, `modalSend`) are observed via real writable `Atom`s or recording `Atom.writable` targets passed in `deps`, read through the Effect `AtomRegistry`.
  - Where `word-challenge` reads `runSessionSnapshot`, a real `Atom` holding `RunSession` context is passed.
- **Effect `Layer`s for runtime requirements**: Suites whose real actions require `TelemetryTracker` or `AtomRegistry` (`run-session`, `word-challenge`, `overdrive-hacks`, `game-data`, `game-settings`) provide `TelemetryTracker.layerTest` and `AtomRegistry.layer` via `Effect.provide(...)` (with `AtomRegistry.layer` supplied where `Atom.get`/`Atom.set` effects run).
- **Scoped retention of `.provide({ actors })` and `.provide({ delays })`**: Tests in `game-data`, `overdrive-hacks`, and `alert` that intentionally hold an actor in an in-flight state (`Effect.never`), inject a transient failure, or shrink a 30-second timeout (`gameDataTimeout: 0`) retain `.provide({ actors })` / `.provide({ delays })` solely for those purposes.
- **Preserved architecture**: No production machine files, dedicated micro-files, or `GameCommandsProvider` / command factory modules are modified.

## Testing Decisions

- **Good test criteria**: Tests assert external behavior—machine state snapshots, context transitions, and observable outputs written to injected atoms/commands—without stubbing or bypassing the machine's own `actions` module.
- **Modules under test**: The six machine modules (`game-settings`, `run-session`, `word-challenge`, `overdrive-hacks`, `game-data`, and `alert`) and their wired `actions` implementations.
- **Prior art**: The `high-score` machine test suite, which already tests the real machine without `.provide({ actions })` by providing Effect `Layer`s and reading observable state/results.

## Out of Scope

- Consolidating or merging dedicated machine micro-files (`setup`, `actions`, `guards`, `helpers`, `models`, `constants`).
- Replacing `GameCommandsProvider` or refactoring `makeGameCommands`.
- Refactoring `word-meta` or `high-score` tests (neither uses `.provide({ actions })`).

## Further Notes

- If any test assertions previously relied on an overridden action callback (such as `failures.push(operation)` in `game-data` or `ran.push("failed")` in `alert`), those assertions should be expressed against observable machine state/context or a captured `Logger` / state transition rather than re-introducing `.provide({ actions })`.
