# 04: Migrate shared hooks and global UI callers to production Game Instance

**What to build:** Update all callers in shared hooks, alerts, and modals so they import **Game Instance** atoms directly from the production **Game Instance** module instead of global or feature re-export shims.

**Blocked by:** None (can start immediately)

**Status:** done

- [ ] Zero imports from global or feature state re-export shims remain in shared hooks and global UI
- [ ] Typecheck passes
