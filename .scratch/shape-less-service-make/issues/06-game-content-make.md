# 06: Convert the game-content service onto the `make` form

**What to build:** The game-content service, a module-scope constant, moves to `make: Effect.succeed({ ... } as const)` with `layer = Layer.effect(this, this.make)`, keeping asset validation at import (no cold-start change).

**Blocked by:** None (can start immediately).

**Status:** completed

- [x] Declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [x] Assets are still decoded/validated at module import, not inside the layer.
- [x] Single `layer`; `layerTest` unchanged.
- [x] Full gate passes.

## Comments

Implemented as the sixth change set of the rollout.

- `GameContent` is now shape-less (`Context.Service<GameContent>()("GameContent", { make: Effect.succeed({ ... } as const) })`), drops the private `GameContentShape` interface, and annotates each method parameter inline.
- `layer` is `Layer.effect(this, this.make)` with no `layerWithoutDependencies` (the construction has no dependencies).
- Asset decoding at module import is untouched: definitions, solutions and keypads are still decoded once and the dictionaries hashed into `HashSet`s at import, outside the layer.
- `layerTest` takes `Partial<GameContent["Service"]>` and keeps its fixture/default behaviour; a new `GameContent.layer` test runs the real construction and checks the decoded assets per language.
- Gate: type-check, lint, format, build, and the full suite (162 tests / 42 files) all pass.
