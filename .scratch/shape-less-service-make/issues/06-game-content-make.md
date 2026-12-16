# 06: Convert the game-content service onto the `make` form

**What to build:** The game-content service, a module-scope constant, moves to `make: Effect.succeed({ ... } as const)` with `layer = Layer.effect(this, this.make)`, keeping asset validation at import (no cold-start change).

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [ ] Assets are still decoded/validated at module import, not inside the layer.
- [ ] Single `layer`; `layerTest` unchanged.
- [ ] Full gate passes.
