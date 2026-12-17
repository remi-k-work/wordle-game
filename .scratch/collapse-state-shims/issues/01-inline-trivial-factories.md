# 01: Inline trivial non-persisted factories into Game Instance composition root

**What to build:** Add an eager machine-binding helper to the machine-atom module, wire the 7 non-persisted machines and selectors (modal, alert, keyboard, game data, word metadata, **High Score**, and **Overdrive Hack** eligibility) directly inside the **Game Instance** composition root, and delete the 7 trivial factory files while keeping the production **Game Instance** export surface unchanged.

**Blocked by:** None (can start immediately)

**Status:** done

- [ ] Eager machine-binding helper added to the machine-atom module
- [ ] All 7 trivial non-persisted factories inlined into the **Game Instance** composition root and their files deleted
- [ ] Substantive factories (persisted hydration, run action, cross-machine commands) remain intact
- [ ] Typecheck and existing **Game Instance** integration tests pass
