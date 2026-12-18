# 04: Migrate run-lifecycle and solutions-language tests to `makeTestGame` + `TestClock`

**What to build:** The **Run** lifecycle and solutions-language switch integration suites run each test in its own isolated `it.effect` + `Effect.scoped` **Game Instance** via `makeTestGame`, advancing **Word Challenge** reveal windows deterministically with `TestClock.adjust` instead of relying on shrunk wall-clock delays.

**Blocked by:** 02: Add scoped `makeTestGame` with shared `TestClock` and live-clock wait guard

**Status:** resolved

- [x] **Run** lifecycle and solutions-language switch tests each create a fresh scoped **Game Instance** per test via `it.effect`
- [x] **Run** lifecycle tests advance **Word Challenge** reveal windows deterministically using `TestClock.adjust` against production `WORD_CHALLENGE_DELAYS`
- [x] All `afterAll`, `Effect.promise`, `TEST_TIMEOUT`, and per-file `run` / `wait` wrappers are removed from both suites
- [x] Both suites pass with `npm test`
