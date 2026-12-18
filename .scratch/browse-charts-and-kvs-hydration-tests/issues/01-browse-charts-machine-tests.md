# 01: Add behavioral tests for `browseChartsMachine`

**What to build:** Add a behavioral test suite for the `browseCharts` machine at the machine actor boundary using `withActor`, `TestClock`, and a spy `navigate` callback passed via `urlSynced` (no `.provide(...)` action stubs).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] `urlSynced` updates `sl` and stores the `navigate` callback while remaining in `idle`
- [x] `solutionsLanguageChanged` enters `debouncing`, updates `sl`, and invokes `navigate("/high-score", { sl })` only after `TestClock.adjust(1000)`, then returns to `idle`
- [x] Rapid `solutionsLanguageChanged` events reset the 1000ms debounce timer and invoke `navigate` once with the latest `sl`
- [x] `urlSynced` arriving while in `debouncing` cancels the pending navigation and returns to `idle`
- [x] `npm run type-check` and the `browseCharts` test file pass
