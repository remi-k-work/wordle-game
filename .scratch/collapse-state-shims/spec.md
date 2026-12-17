Status: ready-for-agent

# Collapse State Re-export Shims & Trivial Factories

## Problem Statement

Navigating from any UI atom back to its **Game Instance** definition currently requires bouncing through up to five shallow modules: a feature-level re-export shim, the production **Game Instance** barrel, the **Game Instance** composition root, a trivial non-persisted factory wrapper, and the machine-atom helper. Seven of the thirteen state factories only wrap actor-atom creation plus simple derived selectors, and twelve feature state files exist solely to re-export symbols from the production **Game Instance**.

## Solution

Eliminate the twelve pure re-export shims so UI callers import directly from the production **Game Instance** module, and inline the seven trivial non-persisted factories into the **Game Instance** composition root (backed by a small eager-binding helper in the machine-atom module). Keep dedicated factories only for state modules that own key-value-store hydration or substantive derived **Run** / **Word Challenge** / **Overdrive Hack** / **Game Settings** logic. No runtime or UI behaviour changes.

## User Stories

1. As a maintainer, I want UI callers to import **Game Instance** atoms directly from the production **Game Instance** module, so that tracing an atom does not bounce through a 4-line re-export shim.
2. As a maintainer, I want all twelve pure re-export shims removed, so that there is one canonical import path for production **Game Instance** atoms.
3. As a maintainer, I want non-persisted machine state (modal, alert, keyboard, game data, word metadata, **High Score**, and **Overdrive Hack** eligibility) wired directly inside the **Game Instance** composition root, so that trivial wrapper factories do not fragment the wiring.
4. As a maintainer, I want an eager-binding helper in the machine-atom module, so that inlining trivial machines does not repeat `createActorAtoms` and `createMachineState` boilerplate.
5. As a maintainer, I want the six substantive state factories (**Game Settings**, **Run** session, **Word Challenge**, **Overdrive Hack** store, run action selector, and cross-machine commands) to remain separate modules, so that key-value-store hydration and complex derived selectors stay isolated and readable.
6. As a maintainer, I want every existing **Game Instance** atom name and type exported by the production **Game Instance** module to remain unchanged, so that UI components keep identical behaviour.
7. As a maintainer, I want the test harness to continue constructing an isolated **Game Instance** through the same composition root seam, so that all **Run**, **Word Challenge**, **Overdrive Hack**, **Game Settings**, and **High Score** integration tests exercise the exact production wiring.
8. As a maintainer, I want typechecking and the full test suite to pass after the cleanup, so that no broken import or subtle selector regression slips in.

## Implementation Decisions

- **Single production export surface.** Delete the twelve pure re-export shims across the global, game, **High Score**, **Overdrive Hack**, and **Game Settings** feature state folders. Update all UI and feature callers to import those atoms directly from the production **Game Instance** module.
- **Keep genuine feature-local state modules untouched.** Feature state modules that define their own atoms rather than re-exporting from the production **Game Instance** (charts, player, and telemetry attributes) stay where they are.
- **Inline trivial non-persisted factories.** Inline the seven trivial factories (modal, alert, keyboard, game data, word metadata, **High Score**, and **Overdrive Hack** `can-apply`) into the **Game Instance** composition root, and delete their factory files.
- **Eager machine-binding helper.** Add a small helper in the machine-atom module that combines `createActorAtoms` and `createMachineState` for eager (non-atom-wrapped) machines, so the composition root stays concise when wiring trivial machines inline.
- **Preserve substantive factories.** Keep the six factories that own key-value-store hydration or multi-machine derived state (**Game Settings**, **Run** session, **Word Challenge**, **Overdrive Hack** store, run action selector, and cross-machine commands) as dedicated factory modules.
- **Preserve ADR-0001 and `GLOSSARY.md`.** This refactor touches only client-side **Game Instance** atom wiring; Effect service declarations (`docs/adr/0001-shape-less-service-make.md`) are unaffected, and all naming aligns with `GLOSSARY.md`.

## Testing Decisions

- **Single composition seam.** Test through the existing **Game Instance** composition root seam used by the state test harness, which constructs a full isolated **Game Instance** per test without mocking individual state factories.
- **External behaviour only.** Tests assert observable atom values, **Run** lifecycle transitions, **Word Challenge** outcomes, **Overdrive Hack** effects, **Game Settings** propagation, and **High Score** triggers—never internal factory structure or import paths.
- **Prior art.** The existing **Game Instance** integration suites (run lifecycle, cross-machine coordination, game-data flow, hydration, and solutions-language fan-out) already exercise this exact seam and serve as the verification suite alongside TypeScript typechecking.

## Out of Scope

- Removing `keyboardMachine` or changing key-filtering responsibilities (tracked separately as Candidate 2).
- Replacing the late-bound `GameCommandsProvider` closure or per-machine action wrappers (tracked separately as Candidate 3).
- Consolidating per-machine micro-files (`setup.ts`, `guards.ts`, `actions.ts`) or changing machine unit test stubs (tracked separately as Candidate 4).
- Refactoring server-side RPC handler forwarding (tracked separately as Candidate 5).

## Further Notes

- Created during the architecture review follow-up alongside `GLOSSARY.md`.
