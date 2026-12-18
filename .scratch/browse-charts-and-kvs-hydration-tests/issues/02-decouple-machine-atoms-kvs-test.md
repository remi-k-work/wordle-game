# 02: Decouple `machine-atoms` KVS hydration test from **Run** mocks

**What to build:** Replace the stubbed **Run** machine (`noopCommands`, `noopActions`, dummy atoms) and hand-rolled `makeMemoryStore` in the `machine-atoms` persisted hydration test with a minimal local `setupEffect` machine and Effect's built-in `KeyValueStore.layerMemory`.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Remove `makeRunSessionMachine`, `noopCommands`, `noopActions`, and `RunSession` imports from the `machine-atoms` test file
- [x] Use a minimal local `setupEffect` machine with schema-validated context/input
- [x] Replace `makeMemoryStore` with `KeyValueStore.layerMemory` from `"effect/persistence"`
- [x] Verify synchronous first-read hydration, deterministic queued-registry flush, and snapshot mirroring back to the schema store
- [x] `npm run type-check` and the `machine-atoms` test file pass
