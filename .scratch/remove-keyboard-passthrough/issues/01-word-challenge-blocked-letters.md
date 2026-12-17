# 01: Support `blockedLettersChanged` and blocked-letter rejection in Word Challenge

**What to build:** **Word Challenge** accepts `blockedLettersChanged`, stores `blockedLetters` separately from `greyLetters`, rejects blocked letters in `isValidLetterKey`, and clears `blockedLetters` on new puzzle / language change — verified through the **Word Challenge** machine interface while `keyboardMachine` remains intact.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] `WordChallenge` context includes `blockedLetters` separately from `greyLetters`
- [x] `blockedLettersChanged` event updates `blockedLetters` in `WordChallenge`
- [x] `isValidLetterKey` rejects letters present in `blockedLetters` (case-insensitive) as well as `greyLetters`
- [x] `blockedLetters` persists across valid guess submissions and resets on new puzzle / `solutionsLanguageChanged`
- [x] `wordChallengeMachine` tests cover blocked-letter rejection, persistence across guess submission, and reset behavior
