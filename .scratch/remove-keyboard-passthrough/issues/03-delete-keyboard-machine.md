# 03: Delete `keyboardMachine` and remove its Game Instance exports

**What to build:** Delete the `keyboardMachine` module and its tests, stop instantiating it in the **Game Instance**, and remove `keyboardMachineAtom` and `keyboardMachineSendAtom` from **Game Instance** exports, with full type-check and test suite green.

**Blocked by:** 02: Route Overdrive Hack sync and keystroke inputs directly to Word Challenge

**Status:** done

- [x] Delete the `keyboardMachine` directory and all its files/tests
- [x] Remove `keyboardMachine` instantiation and `keyboardMachineAtom` / `keyboardMachineSendAtom` from **Game Instance** factory and production exports
- [x] Zero remaining references to `keyboardMachine` or `keyboardActor` across `src/`
- [x] `npm run type-check` and `npm test` pass with zero errors
