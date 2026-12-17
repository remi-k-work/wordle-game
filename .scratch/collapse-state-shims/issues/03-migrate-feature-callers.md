# 03: Migrate High Score, Overdrive Hack, and Game Settings callers to production Game Instance

**What to build:** Update all callers in the **High Score**, **Overdrive Hack**, and **Game Settings** UI features so they import **Game Instance** atoms directly from the production **Game Instance** module instead of their feature re-export shims.

**Blocked by:** None (can start immediately)

**Status:** done

- [ ] Zero imports from feature state re-export shims remain in **High Score**, **Overdrive Hack**, and **Game Settings** UI
- [ ] Typecheck passes
