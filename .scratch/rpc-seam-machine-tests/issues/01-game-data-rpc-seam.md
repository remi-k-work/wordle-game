# 01: Test Game Data machine through real actors at the RPC seam

**What to build:** Game Data machine tests run real `onLoadingActor` and `selectSecretWordActor` against `layerFake(RpcGameClient, ...)`, covering happy-path loading, `solutionsLanguageChanged` reload, load failure/retry, empty-solutions `EmptySolutionsError` failure, and `TestClock.adjust(GAME_DATA_TIMEOUT_MS)` load timeout, while keeping `pickFailsOnce()` only for the word-selection retry-recovery test.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Happy-path loading, secret-word selection, `solutionsLanguageChanged` reload, and load failure/retry run real `onLoadingActor` and `selectSecretWordActor` against `layerFake(RpcGameClient, ...)` with no actor overrides.
- [x] Hung-load timeout runs real `onLoadingActor` with `RpcGameClient` returning `Effect.never` and advances `TestClock.adjust(GAME_DATA_TIMEOUT_MS)` instead of overriding `delays.gameDataTimeout` or using `hangLogic`.
- [x] Empty-solutions failure is covered through the real `selectSecretWordActor` (`EmptySolutionsError`), while `selectSecretWordActor: pickFailsOnce()` is retained only for the word-selection retry-recovery test.
- [x] Typecheck and Game Data tests pass.
