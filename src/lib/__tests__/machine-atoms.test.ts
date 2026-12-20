// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect, Equal, Layer, Option, Schema } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { KeyValueStore } from "effect/persistence";
import { setupEffect } from "@xstate/effect";
import { createActorAtoms } from "@xstate/effect/atom";
import { createMachineState } from "@/lib/machine-atoms";

const KEY = "@test/persistedState";

const PersistedState = Schema.Struct({
  id: Schema.String,
  // `Finite` (not `Number`): a persisted score is a finite domain number, so
  // NaN/Infinity must not decode (effecttsgo schema-number)
  score: Schema.Finite,
});
type PersistedState = typeof PersistedState.Type;

const DEFAULT_STATE: PersistedState = { id: "default", score: 0 };
const persistedState: PersistedState = { id: "persisted-1", score: 42 };

// Minimal local machine wired to KVS input/snapshot mirroring, keeping this
// suite independent of any feature machine's commands or peer atoms
const persistedMachine = setupEffect({
  schemas: {
    context: PersistedState,
    input: PersistedState,
  },
}).createMachine({
  id: "persistedMachine",
  context: ({ input }) => input,
  initial: "ready",
  states: { ready: {} },
});

// A registry whose scheduled work is queued rather than run on a timer, so a test
// can read before hydration and then drain the queue deterministically
const makeQueueRegistry = () => {
  const tasks: Array<() => void> = [];
  const registry = AtomRegistry.make({
    scheduleTask: (task) => {
      tasks.push(task);
      return () => {};
    },
  });

  const flush = () => {
    for (let round = 0; round < 200; round++) {
      if (tasks.length === 0) return;
      for (const task of tasks.splice(0)) task();
    }
    throw new Error("The atom scheduler did not settle");
  };

  return { registry, flush };
};

describe("persisted machine hydration", () => {
  it.effect("builds the actor from persisted state with a synchronous KVS", () =>
    Effect.gen(function* () {
      const { registry, flush } = makeQueueRegistry();
      const store = yield* KeyValueStore.KeyValueStore;

      // Seed the persisted state before the first read
      yield* KeyValueStore.toSchemaStore(store, PersistedState).set(KEY, persistedState);

      const runtime = Atom.context({ memoMap: Layer.makeMemoMapUnsafe() })(
        Layer.mergeAll(Layer.succeed(KeyValueStore.KeyValueStore, store), Layer.succeed(AtomRegistry.AtomRegistry, registry))
      );

      // A sync KVS read feeds the actor's input, and every snapshot is mirrored
      // back into the same KVS
      const persistedAtom = Atom.kvs({
        runtime,
        key: KEY,
        schema: PersistedState,
        defaultValue: () => DEFAULT_STATE,
      }).pipe(Atom.keepAlive);

      const machineBag = Atom.make((get) => createActorAtoms(runtime, persistedMachine, { input: get.once(persistedAtom) })).pipe(Atom.keepAlive);

      const { snapshot } = createMachineState(persistedMachine, machineBag, {
        onSnapshot: (get, current) => {
          if (!Equal.equals(get.once(persistedAtom), current.context)) get.set(persistedAtom, current.context);
        },
      });

      // A synchronous KeyValueStore hydrates during the first read: there is no
      // window where the actor can see the default. (Real Run & Game Settings
      // composition-root hydration is covered by `state/__tests__/hydration.test.ts`.)
      assert.deepEqual(registry.get(snapshot).context, persistedState);

      // Let any still-scheduled runtime work settle; the actor must stay persisted
      flush();
      assert.deepEqual(registry.get(snapshot).context, persistedState);

      // Reading the snapshot mirrors it back; the hydrated value must survive
      yield* Effect.sync(() => registry.get(snapshot));
      flush();
      assert.deepEqual(yield* KeyValueStore.toSchemaStore(store, PersistedState).get(KEY), Option.some(persistedState));
    }).pipe(Effect.provide(KeyValueStore.layerMemory))
  );
});
