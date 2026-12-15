// services, features, and other libraries
import { Deferred, Duration, Effect, Layer, ManagedRuntime, Schema } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Atom, AtomRegistry, Reactivity } from "effect/reactivity";
import { RpcGameClient } from "@/features/game/rpc/client";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { RpcOverdriveHacksClient } from "@/features/overdrive-hacks/rpc/client";
import { RpcTelemetryClient } from "@/features/telemetry/rpc/client";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";

// The cross-machine protocol in `commands.ts` is only reachable through the real
// state atoms, which capture `RuntimeAtom` from `@/lib/runtime-client` at module
// scope. These tests replace that module with this harness, so every machine
// boots against the same static services and the same fresh registry.
//
// This is the short-term seam (Step 8a). The long-term replacement is the
// composition root sketched in `wordle-machine-architecture-step-8.md`.

// Reported when a fan-out never reaches the expected machine state
class AtomWaitTimeout extends Schema.TaggedError<AtomWaitTimeout, { readonly brand: unique symbol }>()("AtomWaitTimeout", {
  label: Schema.String,
  timeoutMillis: Schema.Finite,
}) {}

// A process-local KVS behind the same runtime the machines use; the store stays
// synchronous (like `localStorage`), so hydration lands during the first read
const makeMemoryKeyValueStore = () => {
  const values = new Map<string, string>();
  return KeyValueStore.makeStringOnly({
    get: (key) => Effect.sync(() => values.get(key)),
    set: (key, value) => Effect.sync(() => void values.set(key, value)),
    remove: (key) => Effect.sync(() => void values.delete(key)),
    clear: Effect.sync(() => values.clear()),
    size: Effect.sync(() => values.size),
    keys: Effect.sync(() => Array.from(values.keys())),
  });
};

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
  const timeout = options?.timeout ?? "2 seconds";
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

    return yield* Deferred.await(deferred).pipe(
      Effect.timeoutOrElse({
        duration: timeout,
        orElse: () => Effect.fail(new AtomWaitTimeout({ label, timeoutMillis: Duration.toMillis(timeout) })),
      }),
      Effect.ensuring(Effect.sync(() => unsubscribe?.()))
    );
  });
};

// The RPCs a scenario can override; everything left out keeps the silent
// `None`/failing defaults, so a test only pays for the content it actually drives
export interface TestGameRuntimeOptions {
  readonly gameRpc?: Parameters<typeof RpcGameClient.layerFake>[0];
  readonly highScoreRpc?: Parameters<typeof RpcHighScoreClient.layerFake>[0];
}

// Builds one isolated game runtime per test file: fake RPC clients for every
// feature, the silent telemetry tracker, a fresh registry, and an in-memory KVS.
// The `ManagedRuntime` shares the atom runtime's memo map, so command effects run
// against exactly the services and registry the machine actors use
export const makeTestRuntime = (options: TestGameRuntimeOptions = {}) => {
  const registry = AtomRegistry.make();
  const store = makeMemoryKeyValueStore();

  const testLayer = Layer.mergeAll(
    RpcGameClient.layerFake({
      fetchSolutions: () => Effect.succeedNone,
      fetchDictionary: () => Effect.succeedNone,
      fetchKeypad: () => Effect.succeedNone,
      fetchRiddle: () => Effect.succeedNone,
      fetchDefinition: () => Effect.succeedNone,
      fetchRiddleAudio: () => Effect.succeedNone,
      fetchWordDefinitionAudio: () => Effect.succeedNone,
      ...options.gameRpc,
    }),
    RpcHighScoreClient.layerFake({ ...options.highScoreRpc }),
    RpcTelemetryClient.layerFake({}),
    RpcOverdriveHacksClient.layerFake({}),
    TelemetryTracker.layerTest,
    Reactivity.layer,
    Layer.succeed(AtomRegistry.AtomRegistry, registry),
    Layer.succeed(KeyValueStore.KeyValueStore, store)
  );

  const memoMap = Layer.makeMemoMapUnsafe();
  const RuntimeAtom = Atom.context({ memoMap })(testLayer);
  const RuntimeClient = ManagedRuntime.make(testLayer, { memoMap });

  const runCommand = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Promise<A> => RuntimeClient.runPromise(command);

  const dispose = async () => {
    await RuntimeClient.dispose();
    registry.dispose();
  };

  return {
    registry,
    RuntimeAtom,
    // `player.ts` keys its session atom off the telemetry-bootstrap runtime; the
    // test graph only needs the same KVS and registry, so the same runtime serves
    RuntimeTelemetryStarter: RuntimeAtom,
    RuntimeClient,
    runCommand,
    dispose,
  };
};

export type TestGameRuntime = ReturnType<typeof makeTestRuntime>;
