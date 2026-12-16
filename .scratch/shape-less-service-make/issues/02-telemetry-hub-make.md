# 02: Convert the telemetry hub and cover its scoped construction

**What to build:** The telemetry hub declares its shape from `make` and keeps a single `layer` (its construction has no dependency to hide). A test runs the real construction: events fan out to subscribers, and the bus shuts down when the layer's scope closes.

**Blocked by:** None (can start immediately).

**Status:** completed

- [x] Declared shape-less with `make`, `as const`, inline parameter annotations, one-line comments.
- [x] Keeps a single `layer`; no `layerWithoutDependencies` is added (it would be identical).
- [x] A test drives the real `make` and asserts fan-out to a subscriber and shutdown on scope close.
- [x] `layerTest` behaviour unchanged; full gate passes.

## Comments

Implemented as the second change set of the rollout.

- `TelemetryHub` is now shape-less (`Context.Service<TelemetryHub>()("TelemetryHub", { make })`), returns `{ spanPubSub } as const`, and carries one-line comments; the hand-written shape interface is gone.
- `layer` is a single `Layer.effect(this, this.make)` with no `layerWithoutDependencies` (its `make` has no requirements).
- New `describe("TelemetryHub.layer")` drives the real `make`: a published span reaches every subscriber, and `PubSub.isShutdown` flips to `true` once the layer's scope closes. `layerTest`'s behaviour is unchanged; the fan-out assertion is shared between the two layers.
- Gate: type-check, lint, format, and the full suite (157 tests / 40 files) all pass.
