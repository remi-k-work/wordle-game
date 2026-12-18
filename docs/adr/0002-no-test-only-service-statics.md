# No test-only statics on services

Services expose only production statics — `layer`, and `layerWithoutDependencies` when `make` has requirements. Tests build the real service through its `make` and fake at the dependency boundary (`SqlClient`, `HttpClient`, AI clients) or, for RPC clients, through the shared `layerFake` test helper in `src/domain/__tests__/rpc-client-fake.ts`. A per-service `layerTest` or `layerFake` static duplicates the contract, drifts from `make`, and leaks test-only code into production modules.

## Considered Options

- **Fixture-driven `layerTest` statics on services (the previous convention)** — dropped. The in-memory implementations re-derived real behaviour (for example `HighScoreDB`'s ordering and top-10 cap) and only had tests pinning the fake itself.
- **A `layerFake` static on generated RPC clients** — dropped in favour of the standalone `layerFake` helper. RPC clients are still faked at the RPC boundary with a content fake: faking below them would test serialization/protocol instead of the consumer, and `Layer.mock` needs a cast to bridge the generic client methods. Keeping the helper in test code leaves service classes with production statics only and production `helpers.ts` free of test utilities.
- **Protocol-faithful RPC client `layerTest` (`RpcTest.makeClient`)** — dropped in favour of the same content-fake helper; tests supplied stub handler layers anyway, so it added a second test seam without exercising production server handlers. Handler/protocol coverage is accepted as out of scope for unit tests: handlers are thin wiring type-checked by `Rpc.toLayer`, and DB services have e2e coverage.

## Consequences

- No service class — domain service or generated RPC client — exposes test-only statics; test-only fake code lives in test modules.
- RPC client fakes are content fakes keyed by the client shape: each method accepts the same payload input as the real client and returns an `Effect` of the success value. Typed RPC errors, streaming/queue options, and call options are not modelled until an RPC needs them.
- Tests that run the real `TelemetryTracker` provide a fresh `MetricRegistry` per test runtime because the default registry is process-global; the telemetry worker is not started in tests, so no telemetry reaches the database.
