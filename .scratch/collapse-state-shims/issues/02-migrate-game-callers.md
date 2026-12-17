# 02: Migrate game feature and route callers to production Game Instance

**What to build:** Update all callers in the game feature (`hooks/`, `ui/`) and the game route so they import **Game Instance** atoms directly from the production **Game Instance** module instead of the feature re-export shims.

**Blocked by:** None (can start immediately)

**Status:** done

- [ ] Zero imports from game feature state re-export shims remain in the game feature and game route
- [ ] Typecheck passes
