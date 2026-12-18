# 01: Migrate Word Challenge timed tests to `it.effect` and `TestClock`

**What to build:** The timed **Word Challenge** machine tests (win, loss, and rejected-guess recovery) run deterministically on `it.effect` and `TestClock.adjust` against the production `WORD_CHALLENGE_DELAYS` constants instead of `it.live` and shrunk `{ revealDuration: 10, rejectedDuration: 10 }` overrides.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] **Word Challenge** machine tests construct the machine with default production delays rather than shrunk test delays
- [x] All timed **Word Challenge** tests (`wordWon`, `wordLost`, and `rejected` recovery) use `it.effect` and advance virtual time with `TestClock.adjust`
- [x] The **Word Challenge** machine test suite passes with `npm test`
