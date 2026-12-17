# 02: Route Overdrive Hack sync and keystroke inputs directly to Word Challenge

**What to build:** **Overdrive Hack** syncs EMP-blocked letters directly to `wordChallengeSend`, physical keyboard and on-screen keypad inputs dispatch `keyPressed` directly to `wordChallengeMachineSendAtom`, and **Run** lifecycle integration tests verify EMP letter blocking through **Word Challenge** state and key-rejection behavior.

**Blocked by:** 01: Support `blockedLettersChanged` and blocked-letter rejection in Word Challenge

**Status:** done

- [x] **Overdrive Hack** `syncBlockedLetters` sends `blockedLettersChanged` to `wordChallengeSend` instead of `keyboardSend`
- [x] `OverdriveHacksDeps` and its tests/composition wiring replace `keyboardSend` with `wordChallengeSend`
- [x] Physical keyboard input hook and on-screen keypad component dispatch `keyPressed` directly to `wordChallengeMachineSendAtom`
- [x] **Run** lifecycle integration test verifies EMP-nuked letters via `wordChallengeMachineAtom` and `keyPressed` rejection instead of `keyboardMachineAtom`
