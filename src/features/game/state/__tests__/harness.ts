import { Clock, Deferred, Duration, Effect, Layer, Schema } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Atom, AtomRegistry } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { WORD_CHALLENGE_DELAYS } from "@/features/game/machines/word-challenge/constants";
import { RpcGameClient } from "@/features/game/rpc/client";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { RpcOverdriveHacksClient } from "@/features/overdrive-hacks/rpc/client";
import { RpcTelemetryClient } from "@/features/telemetry/rpc/client";
import { freshMetricRegistry } from "@/features/telemetry/services/__tests__/fresh-metric-registry";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { makeMainLayer, makeRuntime } from "@/lib/runtime-client";
import { createGameState } from "@/state/create-game-state";
import type { RpcClientFake } from "@/domain/__tests__/rpc-client-fake";

class AtomWaitTimeout extends Schema.TaggedError<AtomWaitTimeout, { readonly brand: unique symbol }>()("AtomWaitTimeout", {
  label: Schema.String,
  timeoutMillis: Schema.Finite,
}) {}

const makeMemoryKeyValueStore = (values: Map<string, string> = new Map()) =>
  KeyValueStore.makeStringOnly({
    get: (key) => Effect.sync(() => values.get(key)),
    set: (key, value) => Effect.sync(() => void values.set(key, value)),
    remove: (key) => Effect.sync(() => void values.delete(key)),
    clear: Effect.sync(() => values.clear()),
    size: Effect.sync(() => values.size),
    keys: Effect.sync(() => Array.from(values.keys())),
  });

const waitForAtom = <A>(
  registry: AtomRegistry.AtomRegistry,
  atom: Atom.Atom<A>,
  predicate: (value: A) => boolean,
  options?: { readonly label?: string; readonly timeout?: Duration.Input }
): Effect.Effect<A, AtomWaitTimeout> => {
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

interface TestGameRuntimeOptions {
  readonly gameRpc?: RpcClientFake<typeof RpcGameClient>;
  readonly highScoreRpc?: RpcClientFake<typeof RpcHighScoreClient>;
  readonly persisted?: ReadonlyMap<string, string>;
}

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

export const startWordChallenge = Effect.fnUntraced(function* (game: TestGame) {
  yield* game.wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), { label: "game data ready" });
  yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), { label: "word challenge idle" });
  yield* game.wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), { label: "run session inactive" });

  yield* game.run(Atom.set(game.state.runSessionMachineSendAtom, { type: "newRunStarted" }));
  const runSession = yield* game.wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "playing" }), {
    label: "run session playing",
  });
  const wordChallenge = yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), {
    label: "word challenge typing",
  });

  yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), { label: "overdrive hacks active" });
  yield* game.wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("closed"), { label: "modal closed" });
  return { runSession, wordChallenge };
});

export const submitGuess = Effect.fnUntraced(function* (game: TestGame, word: string) {
  for (const letter of word) {
    yield* game.run(Atom.set(game.state.wordChallengeMachineSendAtom, { type: "keyPressed", pressedKey: letter }));
  }
  yield* game.run(Atom.set(game.state.wordChallengeMachineSendAtom, { type: "keyPressed", pressedKey: "Enter" }));
  yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("revealing"), { label: "word challenge revealing" });
  yield* TestClock.adjust(WORD_CHALLENGE_DELAYS.revealDuration);
});
