Status: ready-for-agent

# Remove keyboardMachine Pass-Through

## Problem Statement

Players' physical keystrokes and on-screen keypad taps currently travel through an extra `keyboardMachine` actor before reaching the **Word Challenge**. That actor holds a single `blockedLetters` array mirrored from **Overdrive Hack** (`emp`) and performs a one-line check before forwarding every `keyPressed` event. Meanwhile, the **Word Challenge** already owns all other keystroke classification and validation (`Enter`, `Backspace`, `greyLetters`), splitting key-filtering across two shallow state machines and forcing UI/hook callers and **Overdrive Hack** to depend on a redundant intermediary.

## Solution

Eliminate the `keyboardMachine` pass-through so physical keyboard input and on-screen keypad taps dispatch `keyPressed` directly to the **Word Challenge**. Have **Overdrive Hack** sync EMP-blocked letters directly to the **Word Challenge** via `blockedLettersChanged`, and let the **Word Challenge** reject blocked letters inside its own letter-validation guard alongside `greyLetters`.

## User Stories

1. As a player, I want physical keystrokes to go straight to the active **Word Challenge**, so that input handling has no unnecessary intermediary hop.
2. As a player, I want on-screen keypad taps to go straight to the active **Word Challenge**, so that physical and on-screen input share a single direct entry point.
3. As a player, I want letters eliminated by the EMP **Overdrive Hack** to be rejected when typed, so that EMP-blocked letters cannot be entered into my current guess.
4. As a player, I want letters eliminated by the EMP **Overdrive Hack** to stay blocked even after I submit a subsequent guess in the same **Word Challenge**, so that guess submission does not accidentally re-enable EMP-nuked letters.
5. As a player, I want EMP-blocked letters to clear when a new **Word Challenge** starts or when the solutions language changes, so that blocks from a previous puzzle never carry over.
6. As a player, I want `Enter` and `Backspace` to remain unaffected by EMP-blocked letters, so that I can always submit or edit my guess.
7. As a player, I want letters already ruled out as grey by previous guesses to remain blocked as before, so that existing **Word Challenge** validation stays intact.
8. As a maintainer, I want `keyboardMachine` and its entire directory removed, so that there is no shallow pass-through machine left in the codebase.
9. As a maintainer, I want `keyboardMachineAtom` and `keyboardMachineSendAtom` removed from the **Game Instance** public exports, so that callers only see the **Word Challenge** send interface.
10. As a maintainer, I want **Overdrive Hack** to push `blockedLettersChanged` directly to the **Word Challenge** send atom, so that the cross-machine dependency is direct and explicit without introducing circular factory dependencies.
11. As a maintainer, I want **Word Challenge** to remain decoupled from **Overdrive Hack** internals (receiving only a generic `blockedLettersChanged` event), so that **Word Challenge** can be tested and reasoned about independently.
12. As a maintainer, I want **Run** lifecycle integration tests to verify EMP letter blocking through **Word Challenge** state and key-rejection behavior rather than a deleted keyboard actor, so that the test suite validates real domain behavior.

## Implementation Decisions

- **Direct key routing**: Physical keyboard input hook and on-screen keypad component dispatch `keyPressed` directly to the **Word Challenge** send atom (`wordChallengeMachineSendAtom`) instead of `keyboardMachineSendAtom`.
- **Direct blocked-letter sync from Overdrive Hack**: Update **Overdrive Hack**'s dependency interface so `syncBlockedLetters` targets `wordChallengeSend` (receiving `blockedLettersChanged`) instead of `keyboardSend`. **Overdrive Hack** continues to emit `blockedLettersChanged` with `empNukedLetters` when EMP completes and with an empty list on `puzzleEnded` and `solutionsLanguageChanged`.
- **Word Challenge `blockedLetters` state**: Extend the **Word Challenge** schema/context with a `blockedLetters` field (stored as `HashSet(Letter)` or `Array(Letter)`, initialized empty) kept separate from `greyLetters`. Keeping them separate ensures `submitGuessContext` recomputing `greyLetters` from submitted guesses never overwrites EMP-blocked letters.
- **Word Challenge event and reset lifecycle**: Add `blockedLettersChanged` (payload `blockedLetters: Array(Letter)`) to the **Word Challenge** machine's top-level `on` transitions so it updates `context.blockedLetters` in any active or idle state. Reset `blockedLetters` to empty whenever a new puzzle starts (`startNewPuzzleContext`) or game data resets (`saveGameDataContext` / `solutionsLanguageChanged`).
- **Unified letter-key guard**: Update the **Word Challenge** `isValidLetterKey` guard to reject letters present in either `greyLetters` or `blockedLetters` (case-insensitively normalized via `classifyKey`).
- **Complete removal of `keyboardMachine`**: Delete the `keyboardMachine` module and its unit tests, remove its instantiation from the **Game Instance** factory, and remove `keyboardMachineAtom` and `keyboardMachineSendAtom` from the **Game Instance** return shape and production exports.
- **No glossary or ADR changes**: `keyboard` was an implementation detail rather than a domain concept, and removing a shallow pass-through is straightforward and reversible, so neither `GLOSSARY.md` nor `docs/adr/` is modified.

## Testing Decisions

- **Testing philosophy**: Test through each module's public machine/actor interface (`sendAndAwait` and snapshot assertions, plus **Game Instance** lifecycle behavior) rather than testing internal helpers or deleted pass-through abstractions.
- **Testing seams**:
  1. **Word Challenge machine seam** (existing unit test suite): Send `blockedLettersChanged` followed by `keyPressed` for blocked vs. unblocked letters (case-insensitive), verify blocked letters are not appended to `currentGuessWord`, verify they remain blocked after a valid guess submission, and verify they clear on `secretWordPicked` / `solutionsLanguageChanged`.
  2. **Overdrive Hack machine seam** (existing unit test suite): Keep verifying via the injected `syncBlockedLetters` action stub that EMP completion, `puzzleEnded`, and `solutionsLanguageChanged` emit the expected `blockedLetters` lists.
  3. **Game Instance lifecycle seam** (existing `run-lifecycle` integration test): Remove assertions on `keyboardMachineAtom`, and instead assert that after an EMP **Overdrive Hack** completes, `wordChallengeMachineAtom` reflects the EMP-nuked `blockedLetters` and typing a nuked letter into `wordChallengeMachineSendAtom` is ignored while non-nuked letters still type.
- **Prior art**: Existing `@effect/vitest` + `@xstate/effect/test` (`sendAndAwait`) tests on `wordChallengeMachine`, `overdriveHacksMachine`, and `run-lifecycle`.

## Out of Scope

- Removing `GameCommandsProvider` or per-machine `actions.ts` wrappers (Candidate 3).
- Consolidating per-machine micro-files or refactoring existing `.provide({ actions })` test stubs across unrelated machines (Candidate 4).
- Modifying **Overdrive Hack** keypad color derivation (`overdriveHacksKeypadColorsAtom`), which already derives greyed-out EMP keys from `empNukedLetters`.
- Changing `GLOSSARY.md` or adding new ADRs.

## Further Notes

- Removing `keyboardMachine` reduces the number of active actors per **Game Instance** by one and deepens `wordChallengeMachine` as the single authoritative boundary for **Word Challenge** keystroke acceptance.
