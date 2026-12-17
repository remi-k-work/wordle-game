# 02: Test `run-session` and `word-challenge` machines through their real interface

**What to build:** Update the **Run** session and **Word Challenge** machine test suites to remove `.provide({ actions })`, supplying `AtomRegistry.layer`, `TelemetryTracker.layerTest`, real/recording `Atom`s (`runResult`, `highScoreSend`, `runSessionSnapshot`, `runSessionSend`), and recording `commands` in `deps` so state transitions and real `actions` side effects are verified together.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] **Run** session machine tests run without `.provide({ actions })`, using `AtomRegistry.layer` and `TelemetryTracker.layerTest` and asserting `runResult` writes, `highScoreSend` events, and `commands` calls
- [x] **Word Challenge** machine tests run without `.provide({ actions })`, using `AtomRegistry.layer` and `TelemetryTracker.layerTest` and asserting `runSessionSend` win/loss events
- [x] Both test files and `npm run type-check` pass
