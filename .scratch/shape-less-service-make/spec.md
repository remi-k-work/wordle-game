# Shape-less service declarations via `make`

## Problem Statement

The project's Effect services are declared three inconsistent ways: most hand-roll a static `layer` from `Effect.gen` behind a named `XShape` interface, a few use `Layer.succeed` over module-scope constants, and only one uses the official `Context.Service` `make` form end to end. So a service's surface is written twice (interface plus implementation) and can drift, there is no single documented convention to follow when adding a service, and because most services are built by their `layer`, the construction path is often untested — the HTTP service and the database services have never had their real `make` executed by a test.

## Solution

Adopt one convention across every service: declare it shape-less with `Context.Service`'s `make` form, `as const`, inline parameter annotations, and one-line comments, exposing the `layer` / `layerWithoutDependencies` static pair only where `layer` actually provides a dependency away. Route test coverage through the layer boundary — real construction with a faked dependency for the implementation side, `layerTest` for the consumer side. Record the convention in an ADR and a coding standard. No service behaviour changes.

## User Stories

1. As a maintainer, I want one documented way to declare a service, so that I stop re-deciding the right shape every time.
2. As a maintainer, I want the service shape inferred from `make`, so that the implementation is the only source of truth and cannot drift from a hand-written interface.
3. As a maintainer, I want `make`'s returned object to end in `as const`, so that the inferred surface is readonly.
4. As a maintainer, I want `layerWithoutDependencies` exposed only where it differs from `layer`, so that no static advertises a seam that is not there.
5. As a maintainer, I want the HTTP service on the new form, so that I can test its real construction — request mapping, retry, and the generation-id read — without a live API.
6. As a maintainer, I want the telemetry hub's real construction exercised, so that its scoped event bus and its shutdown on scope close are covered.
7. As a maintainer, I want the chart, telemetry, and high-score services to expose a database-client seam, so that a test can inject a database client through a documented entry point.
8. As a maintainer, I want those services' production layer to be fully wired (database client included), so that the composition root and the RPC handlers stop re-supplying it.
9. As a maintainer, I want the chart end-to-end tests to inject their Postgres container through that documented seam, so that they exercise the real query wiring rather than a copy of it.
10. As a maintainer, I want the constant services on the same `make` form, so that the convention is uniform even where there is nothing to inject.
11. As a maintainer, I want the test-ref services and the Postgres container helper converted, so that nothing is left on the old declaration form.
12. As a maintainer, I want the Worker-only import problem handled once, so that Node tests can import services whose layer pulls in the Worker runtime binding.
13. As a maintainer, I want each service converted in its own change set, so that I can review and revert it independently.
14. As a maintainer, I want every change set to keep the whole suite green, so that no step is a leap of faith.
15. As a maintainer, I want at least one test per converted service that runs its real construction, so that the new seam cannot rot.
16. As a reviewer, I want the rule captured as a coding standard, so that I can enforce it at review time.
17. As a future engineer, I want an ADR explaining the decision and the rejected alternatives, so that I do not "fix" it back to named interfaces.
18. As a consumer-test author, I want `layerTest` kept wherever it exists today, so that handler and machine tests never reach the network, AI, or database.
19. As a reader, I want service files to carry one-line comments, so that they stay scannable.
20. As a maintainer, I want the rollout ordered so that the database-service restructure lands together with its consumers already updated, so that nothing breaks mid-sweep.
21. As a maintainer, I want the services that cannot have a meaningful dependency seam to keep a single `layer`, so that the codebase does not carry misleading statics.
22. As a maintainer, I want the reference service left as the example, so that new services have a template to copy.

## Implementation Decisions

- **Convention.** Every service is declared shape-less: `Context.Service<Self>()(id, { make })`, no named `XShape`, method parameters annotated inline, `make` returning a plain object literal ending in `as const`, one-line comments. Statics only where meaningful: `layer` (production wiring), `layerWithoutDependencies` (only when `make`'s requirement is non-empty), `layerTest` (kept where it exists). The reference is the already-converted enrichment service.
- **Dependency-seam criterion.** `layerWithoutDependencies` exists only where it differs from `layer`. Outcome: the HTTP service and the three database services get the pair; the telemetry hub, the game-content service, and the telemetry-tracker service keep a single `layer` because their `make` has no requirements.
- **HTTP service.** `make` reads the API key config and yields the HTTP client; `layer` provides the fetch client; `layerWithoutDependencies` exposes the HTTP client; `layerTest` is unchanged.
- **Database services, restructured for symmetry.** Each database service's `layer` bakes the Worker Postgres client; `layerWithoutDependencies` exposes the SQL client. Their consumers — the composition root and the two RPC handlers — drop the now-redundant client provide; the chart end-to-end tests switch to `layerWithoutDependencies` to keep injecting their container.
- **Worker-only import.** Baking the Worker Postgres client pulls the Worker runtime binding into those modules, which Node (vitest) cannot resolve. Add a test-time alias mapping that specifier to a stub so Node tests can import the modules; tests never build the wired `layer`.
- **Constant services.** `make: Effect.succeed({ ... } as const)` with `layer = Layer.effect(this, this.make)`.
- **Test-only services.** The two test-ref services use `make: Ref.make(...)`; the Postgres container helper uses `make: Effect.acquireRelease(...)` and keeps its client layer.
- **Documentation.** ADR-0001 records the decision, the rejected explicit-interface alternative, the rejected blanket-static alternative, and the Worker-binding consequence; the coding standard records the rule. Both are drafted alongside this spec.
- **Sequencing.** Eight change sets: HTTP service; telemetry hub; chart service (which introduces the test-time alias); telemetry DB service; high-score DB service; game-content service; telemetry-tracker service; then the test-ref services and the container helper.

## Testing Decisions

- **What makes a good test here:** it runs the service's real construction with a faked dependency and asserts externally observable behaviour only; it is deterministic (no polling or wall-clock sleeps).
- **The seam.** One seam — the layer boundary — with two faces. Implementation side: `layerWithoutDependencies` plus an injected dependency (real `make`, faked client). Consumer side: `layerTest` (unchanged). No new seam types are introduced; the test-time alias is import plumbing, not a seam.
- **What gets tested.** HTTP service: real `make` over a faked HTTP client, asserting the request shape and the returned audio plus generation id. Telemetry hub: real `make`, asserting fan-out and shutdown with the scope. Database services: real `make` over the Postgres container in the existing Docker end-to-end suite, now through `layerWithoutDependencies`.
- **Regression bar.** Every existing suite stays green (currently 152 tests across 40 files).
- **Prior art.** The enrichment service's test (real `make` over a faked transport), the chart end-to-end tests (real layer over a container), and the telemetry-hub test.

## Out of Scope

- The logging middleware (it is an `RpcMiddleware.Service`, not a `Context.Service`), the RPC-client factory and its clients (already shape-less), and the AI switch (a `Context.Reference`).
- Any behaviour change to a service method; machines, guards, schemas, copy, and the secret-word test log are untouched.
- Adding `layerWithoutDependencies` where it cannot differ.
- Enforcing the convention with a lint rule (possible follow-up).
- A project glossary (no new domain terms are introduced).

## Further Notes

- Target: Effect 4.2.1. The convention follows the official `Context.Service` "Defining Services" documentation.
- The convention's ADR and the coding standard are already drafted in the working tree and should be committed before or with the first change set.
- Commit discipline: one change set per service, reviewed and committed by the maintainer, never batched into a single sweep.
