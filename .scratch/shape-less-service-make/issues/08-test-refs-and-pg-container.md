# 08: Convert the test-ref services and the Postgres container helper

**What to build:** The two test-ref services move to `make: Ref.make(...)`; the Postgres container helper moves to `make: Effect.acquireRelease(...)` and keeps the client layer it exposes to the end-to-end tests.

**Blocked by:** 04, 05 (the test-ref services live in the same modules as the two DB services).

**Status:** ready-for-agent

- [ ] Both test-ref services are declared shape-less with `make` (the shape is a `Ref`, so no `as const`).
- [ ] The container helper uses `make: Effect.acquireRelease(...)`, keeps its client layer, and the Docker end-to-end tests pass.
- [ ] Full gate passes.
