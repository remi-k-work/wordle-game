# 03: Test `overdrive-hacks` machine through its real interface

**What to build:** Update the **Overdrive Hack** machine test suite to remove `.provide({ actions })`, supplying `AtomRegistry.layer` and recording `wordChallengeSend`, `runSessionSend`, and `modalSend` atoms in `deps` so `syncBlockedLetters`, `chargeHack`, `onOverrideHackApplied`, and `logHackFailure` run through the real machine interface while keeping `.provide({ actors })` only for the intentional `hang` actor tests.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] **Overdrive Hack** machine tests run without `.provide({ actions })` and verify `blockedLettersChanged` and other atom dispatches through injected `deps`
- [x] `.provide({ actors })` is retained only for holding `applying*` states in-flight with `hang`
- [x] The test file, `npm run type-check`, and the full `npm test` suite pass
