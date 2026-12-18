# Coding standards

Judgement calls a reviewer (human or agent) should enforce. Mechanical rules — a fixed syntactic pattern, a banned API, an import shape — belong in the linter (`vite.config.ts`) or a hook, not here. `docs/adr/` records the _why_ behind a standard; this file records the _what to follow_.

## Defining an Effect service

Every service extends `Context.Service` shape-less:

```ts
export class Foo extends Context.Service<Foo>()("Foo", {
  make: Effect.gen(function* () {
    // ...
    return {
      doThing: (arg: SomeType) => /* ... */,
    } as const;
  }),
}) { /* statics */ }
```

- **No named `XShape` interface.** The shape is inferred from `make`; annotate each method parameter inline instead.
- **`make` returns an object literal ending in `as const`** — this keeps the inferred surface `readonly`. Skip `as const` only when the shape is not an object literal (for example a `Ref`).
- **Statics only when they carry information:**
  - `layer` — production wiring.
  - `layerWithoutDependencies` — **only** when `layer` provides a dependency away (`make`'s `R ≠ never`). Never add it where it would be identical to `layer`.
- **No test-only statics.** Tests build the real service through `layer`/`layerWithoutDependencies` and fake at the dependency boundary (`SqlClient`, `HttpClient`, AI clients); RPC clients are faked with the shared `layerFake` test helper (`src/domain/__tests__/rpc-client-fake.ts`). A service-level fake reimplements the contract and drifts from `make`.
- **One-line comments only** — no comment walls.

Reference implementation: `src/services/word-enrichment.server.ts`.
Rationale and rejected alternatives: [ADR-0001](./docs/adr/0001-shape-less-service-make.md), [ADR-0002](./docs/adr/0002-no-test-only-service-statics.md).
