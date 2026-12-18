# 02: Test Overdrive Hacks machine through real actors at the RPC seam

**What to build:** Overdrive Hacks machine tests seed Word Challenge `deps` atoms and run real `applyEmpHackActor`, `applySonarHackActor`, `applyOverrideHackActor`, and `fetchOverrideAudioActor` against `layerFake(RpcOverdriveHacksClient, ...)`, covering EMP, Sonar, Override + Override audio success/failure, and in-flight affordability/concurrency guards via `fetchOverride: () => Effect.never` with zero `hangLogic` stubs in the main suite (leaving `charging.test.ts` focused as-is).

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Test setup seeds `theSecretWord`, `keypad`, `wordleGuesses`, and `settingsSolutionsLanguage` atoms with valid Word Challenge defaults.
- [x] EMP, Sonar, and Override (including Override audio fetch) completion and failure tests run real actors against `layerFake(RpcOverdriveHacksClient, ...)` with no `.provide({ actors: ... })` overrides.
- [x] In-flight affordability and concurrency guard tests request `"override"` with `fetchOverride: () => Effect.never` so `applyingOverrideHack` holds at the RPC seam, removing `hangLogic` from the main Overdrive Hacks suite.
- [x] Isolated `charging.test.ts` remains focused on the machine's `Option.isSome` / `Option.isNone` charging rule.
- [x] Typecheck and Overdrive Hacks tests pass.
