# 01: Test `game-settings`, `game-data`, and `alert` machines through their real interface

**What to build:** Update the **Game Settings**, `game-data`, and `alert` machine test suites so none of them bypass `actions` with `.provide({ actions })`. **Game Settings** and `game-data` observe fan-out calls through recording `commands` supplied in `deps` (with `game-data` asserting failure state/context rather than a stubbed `onGameDataFailed`), and `alert` exercises its real `logFailure` action on callback failure. `.provide({ actors })` and `.provide({ delays })` remain only for hanging, retry, and `gameDataTimeout: 0` cases.

**Blocked by:** None (can start immediately)

**Status:** done

- [x] **Game Settings** machine tests run without `.provide({ actions })` and assert language fan-out via injected `commands`
- [x] `game-data` machine tests run without `.provide({ actions })`, assert `publishGameData`/`publishSecretWord` via injected `commands`, and verify failure states/context directly
- [x] `alert` machine tests run without `.provide({ actions })`, keeping `.provide({ actors })` only for the in-flight `hang` test
- [x] All three test files and `npm run type-check` pass
