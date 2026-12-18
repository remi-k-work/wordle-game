// services, features, and other libraries
import { Clock, Deferred, Duration, Effect, Layer, Schema } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Atom, AtomRegistry } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { RpcGameClient } from "@/features/game/rpc/client";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { RpcOverdriveHacksClient } from "@/features/overdrive-hacks/rpc/client";
import { RpcTelemetryClient } from "@/features/telemetry/rpc/client";
import { freshMetricRegistry } from "@/features/telemetry/services/__tests__/fresh-metric-registry";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { makeMainLayer, makeRuntime } from "@/lib/runtime-client";
import { createGameState } from "@/state/create-game-state";

// types
import type { RpcClientFake } from "@/domain/__tests__/rpc-client-fake";

// These integration tests drive one game instance built by the real composition
// root. `makeMainLayer` is rebuilt with fake RPCs, the real telemetry tracker
// (the telemetry worker is not started), a fresh atom registry and metric
// registry, and an in-memory KVS, so no test touches the browser singletons and
// no `vi.mock` of the production module is needed.

// Reported when a fan-out never reaches the expected machine state
class AtomWaitTimeout extends Schema.TaggedError<AtomWaitTimeout, { readonly brand: unique symbol }>()("AtomWaitTimeout", {
  label: Schema.String,
  timeoutMillis: Schema.Finite,
}) {}

// A process-local KVS behind the same runtime the machines use; the store stays
// synchronous (like `localStorage`), so hydration lands during the first read.
// The backing map is passed in so a scenario can seed persisted values and then
// assert exactly what the app would have written back
const makeMemoryKeyValueStore = (values: Map<string, string> = new Map()) =>
  KeyValueStore.makeStringOnly({
    get: (key) => Effect.sync(() => values.get(key)),
    set: (key, value) => Effect.sync(() => void values.set(key, value)),
    remove: (key) => Effect.sync(() => void values.delete(key)),
    clear: Effect.sync(() => values.clear()),
    size: Effect.sync(() => values.size),
    keys: Effect.sync(() => Array.from(values.keys())),
  });

// The registry delivers state changes to subscribers through its scheduler, so
// the value can already be new while the subscriber has not run yet. Wait on the
// subscription instead of polling: the predicate resolves a `Deferred`, and the
// timeout only turns a stuck state into a readable failure
export const waitForAtom = <A>(
  registry: AtomRegistry.AtomRegistry,
  atom: Atom.Atom<A>,
  predicate: (value: A) => boolean,
  options?: { readonly label?: string; readonly timeout?: Duration.Input }
): Effect.Effect<A, AtomWaitTimeout> => {
  // Generous by default: a scenario's first read boots several machines and may
  // wait on fake RPC round-trips, and the parallel workers slow all of that down.
  // The guard only exists to turn a stuck state into a readable failure, so a
  // slow failure is cheaper than a flaky one; a scenario that genuinely needs a
  // tighter (or looser) bound can still pass its own timeout
  const timeout = options?.timeout ?? "5 seconds";
  const label = options?.label ?? "atom";

  return Effect.gen(function* () {
    const current = registry.get(atom);
    if (predicate(current)) return current;

    const deferred = yield* Deferred.make<A>();
    let unsubscribe: (() => void) | undefined;

    const check = (value: A) => {
      if (predicate(value)) Deferred.doneUnsafe(deferred, Effect.succeed(value));
    };

    unsubscribe = registry.subscribe(atom, check);
    // Re-check after subscribing so a change between the first read and the
    // subscription cannot be missed
    check(registry.get(atom));

    const clock = yield* Clock.Clock;
    const waitEffect = Deferred.await(deferred).pipe(
      Effect.timeoutOrElse({
        duration: timeout,
        orElse: () => Effect.fail(new AtomWaitTimeout({ label, timeoutMillis: Duration.toMillis(timeout) })),
      })
    );

    return yield* ("withLive" in clock ? TestClock.withLive(waitEffect) : waitEffect).pipe(Effect.ensuring(Effect.sync(() => unsubscribe?.())));
  });
};

// The RPCs a scenario can override; everything left out keeps the silent
// `None`/failing defaults, so a test only pays for the content it actually drives
interface TestGameRuntimeOptions {
  readonly gameRpc?: RpcClientFake<typeof RpcGameClient>;
  readonly highScoreRpc?: RpcClientFake<typeof RpcHighScoreClient>;
  // Values already in the KVS before the first atom read, so a scenario can start
  // from a returning user's persisted run/settings; a synchronous store hydrates
  // during that first read, exactly like `localStorage` in the browser
  readonly persisted?: ReadonlyMap<string, string>;
}

// Builds one isolated game instance per test file on the real composition root:
// the main layer is rebuilt with fake RPC clients for every feature, the real
// telemetry tracker, a fresh atom registry and metric registry, and an in-memory
// KVS. The `ManagedRuntime` shares the atom runtime's memo map, so command
// effects run against exactly the services and registry the machine actors use.
// The raw KVS map is returned so a scenario can seed or inspect persisted values
const buildTestLayer = (registry: AtomRegistry.AtomRegistry, values: Map<string, string>, options: TestGameRuntimeOptions) => {
  const store = makeMemoryKeyValueStore(values);
  return Layer.mergeAll(
    makeMainLayer({
      gameRpc: layerFake(RpcGameClient, {
        fetchSolutions: () => Effect.succeedNone,
        fetchDictionary: () => Effect.succeedNone,
        fetchKeypad: () => Effect.succeedNone,
        fetchRiddle: () => Effect.succeedNone,
        fetchDefinition: () => Effect.succeedNone,
        fetchRiddleAudio: () => Effect.succeedNone,
        fetchWordDefinitionAudio: () => Effect.succeedNone,
        ...options.gameRpc,
      }),
      highScoreRpc: layerFake(RpcHighScoreClient, { ...options.highScoreRpc }),
      overdriveHacksRpc: layerFake(RpcOverdriveHacksClient, {}),
      telemetryRpc: layerFake(RpcTelemetryClient, {}),
      atomRegistry: Layer.succeed(AtomRegistry.AtomRegistry, registry),
      keyValueStore: Layer.succeed(KeyValueStore.KeyValueStore, store),
    }),
    freshMetricRegistry
  );
};

// Scoped Game Instance fixture for `it.effect`: shares the test's `TestClock`
// with `RuntimeAtom` so XState `after` delays advance deterministically under
// `TestClock.adjust`, and disposes the isolated `AtomRegistry` on scope exit
export const makeTestGame = Effect.fn("makeTestGame")(function* (options: TestGameRuntimeOptions = {}) {
  const clock = yield* Clock.Clock;
  const values = new Map<string, string>(options.persisted);

  const registry = yield* Effect.acquireRelease(
    Effect.sync(() => AtomRegistry.make()),
    (reg) => Effect.sync(() => reg.dispose())
  );

  const layer = Layer.mergeAll(buildTestLayer(registry, values, options), Layer.succeed(Clock.Clock, clock));
  const { RuntimeAtom } = makeRuntime(layer);
  const state = createGameState(RuntimeAtom, {
    sessionId: Atom.make("test-session"),
    // The high score's success toast goes to the shared UI manager in production;
    // a scenario asserts the resulting machine/atom state, not the toast, so a
    // no-op keeps the UI runtime out of the tests
    showToast: () => {},
  });

  const run = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A, E> =>
    Effect.provideService(command, AtomRegistry.AtomRegistry, registry);

  const wait = <A>(
    atom: Atom.Atom<A>,
    predicate: (value: A) => boolean,
    waitOptions?: { readonly label?: string; readonly timeout?: Duration.Input }
  ): Effect.Effect<A, AtomWaitTimeout> => waitForAtom(registry, atom, predicate, waitOptions);

  return { registry, state, values, run, wait };
});

export type TestGame = Effect.Success<ReturnType<typeof makeTestGame>>;
