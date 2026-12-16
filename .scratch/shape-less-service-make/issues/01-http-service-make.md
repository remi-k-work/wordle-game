# 01: Convert the HTTP service and cover its real construction

**What to build:** The HTTP (OpenRouter) service declares its shape from `make` and exposes `layer` (fully wired), `layerWithoutDependencies` (exposes the HTTP client), and the existing `layerTest`. Its real construction runs in a test for the first time: over a faked HTTP client, asserting the outgoing request and the returned audio plus generation id.

**Blocked by:** None (can start immediately).

**Status:** completed

- [x] The service is declared shape-less with `make`, `as const`, inline parameter annotations, and one-line comments.
- [x] `layer` has no remaining HTTP-client requirement; `layerWithoutDependencies` exposes the HTTP client.
- [x] A test drives the real `make` through `layerWithoutDependencies` with a faked HTTP client and asserts the request shape/URL, the returned audio, and the generation id.
- [x] The existing `layerTest` behaviour is unchanged.
- [x] The full gate passes: type-check, lint, format, complete test suite.

## Comments

Implemented as the first change set of the rollout.

- `OpenRouter` is now shape-less (`Context.Service<OpenRouter>()("OpenRouter", { make })`), returns `as const`, annotates its parameter inline, and carries one-line comments.
- `layer` bakes `FetchHttpClient.layer`; `layerWithoutDependencies` exposes `HttpClient.HttpClient`; `layerTest` is unchanged.
- New `src/services/__tests__/fake-http-client.ts` extracts the shared fake transport; `open-router.test.ts` drives the real `make` through `layerWithoutDependencies` (request mapping, missing generation id, transient-retry) and `word-enrichment.test.ts` reuses the helper.
- Gate: type-check, lint, format, and the full suite (155 tests / 40 files) all pass; build green.
