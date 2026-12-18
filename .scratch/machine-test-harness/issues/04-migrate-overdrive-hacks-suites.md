# 04: Migrate Overdrive Hack machine suites and deps factory to Machine Test Harness

**What to build:** Convert the shared **Overdrive Hack** test dependency module into a per-test `makeOverdriveHacksDeps` factory backed by `makeEventSink`, and migrate both the **Overdrive Hack** charging and main machine suites onto `withActor`, `makeEventSink`, and `hangLogic`.

**Blocked by:** 01: Create shared Machine Test Harness and migrate root machine suites

**Status:** resolved

- [x] Shared **Overdrive Hack** test dependencies are created per test via `makeOverdriveHacksDeps()` using `makeEventSink`
- [x] Both **Overdrive Hack** charging and main machine suites run via `withActor` and `hangLogic`
- [x] Local `testLayer`, `hang`, and module-level `Atom.writable` sinks are removed
