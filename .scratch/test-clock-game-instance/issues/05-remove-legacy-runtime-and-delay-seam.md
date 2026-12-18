# 05: Remove `makeTestRuntime` and `wordChallengeDelays` test-only seam

**What to build:** The legacy `makeTestRuntime` helper is deleted from the integration harness, and the test-only `wordChallengeDelays` / `delays` parameter is removed from `createGameState`, `makeWordChallengeState`, and `makeWordChallengeMachine`, leaving zero test-only timing seams in production code.

**Blocked by:** 01: Migrate Word Challenge timed tests to `it.effect` and `TestClock`, 03: Migrate hydration, game-data-flow, and cross-machine tests to `makeTestGame`, 04: Migrate run-lifecycle and solutions-language tests to `makeTestGame` + `TestClock`

**Status:** resolved

- [x] `makeTestRuntime` is removed from the **Game Instance** integration harness
- [x] `wordChallengeDelays` / `delays` (and `WordChallengeDelays` override parameter) is removed from `createGameState`, `makeWordChallengeState`, and `makeWordChallengeMachine`
- [x] `npm run type-check` and `npm test` pass with zero errors
