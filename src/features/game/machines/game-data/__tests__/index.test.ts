import { assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Layer, Option } from "effect";
import { TestClock } from "effect/testing";
import { createEffectLogic } from "@xstate/effect";
import { gameDataMachine } from "@/features/game/machines/game-data";
import { EmptySolutionsError } from "@/features/game/machines/game-data/errors";
import { RpcGameClient } from "@/features/game/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { withActor } from "@/lib/__tests__/machine-harness";
import { makeGameCommandsFake, makeGameSettingsPeerFake } from "@/features/game/machines/__tests__/peer-fakes";
import type { EffectSourceArgs } from "@xstate/effect";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { RpcClientFake, RpcClientLayer } from "@/domain/__tests__/rpc-client-fake";
import { GAME_DATA_TIMEOUT_MS } from "@/features/game/machines/game-data/constants";

const loadedGameData = {
  solutions: Option.some(["APPLE"] as const),
  dictionary: Option.some(HashSet.fromIterable(["APPLE"])),
  keypad: Option.some(["A", "P", "L", "E"] as const),
};

const makeRpcLayer = (overrides: RpcClientFake<typeof RpcGameClient> = {}) =>
  layerFake(RpcGameClient, {
    fetchSolutions: () => Effect.succeed(loadedGameData.solutions),
    fetchDictionary: () => Effect.succeed(loadedGameData.dictionary),
    fetchKeypad: () => Effect.succeed(loadedGameData.keypad),
    ...overrides,
  });

const pickFailsOnce = () => {
  let attempts = 0;
  return createEffectLogic((_args: EffectSourceArgs<unknown>) => {
    attempts += 1;
    return attempts === 1 ? Effect.fail(new EmptySolutionsError({ reason: "empty" })) : Effect.succeed("APPLE");
  });
};

const makeTestLayer = (rpcLayer: RpcClientLayer<typeof RpcGameClient> = makeRpcLayer()) => {
  const commands = makeGameCommandsFake();
  const settings = makeGameSettingsPeerFake({ solutionsLanguage: "En" });
  return {
    calls: commands.calls,
    layer: Layer.mergeAll(settings.layer, commands.layer, rpcLayer),
  };
};

describe("gameDataMachine", () => {
  it.effect("loads game data and becomes ready, notifying the word challenge", () => {
    const { layer, calls } = makeTestLayer();
    return withActor(
      gameDataMachine,
      ({ waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("ready"));

          assert.isTrue(Option.isSome(snapshot().context.solutions));
          assert.deepEqual(calls, ["publishGameData:some"]);
        }),
      { layer }
    );
  });

  it.effect("picks a secret word on request and returns to ready", () => {
    const { layer, calls } = makeTestLayer();
    return withActor(
      gameDataMachine,
      ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("ready"));
          yield* send({ type: "nextWordRequested" });
          yield* waitFor((current) => current.matches("ready") && calls.some((call) => call.startsWith("publishSecretWord")));

          assert.deepEqual(calls, ["publishGameData:some", "publishSecretWord:APPLE"]);
        }),
      { layer }
    );
  });

  it.effect("reloads for a new language when the solutions language changes", () => {
    const loadLanguages: SolutionsLanguage[] = [];
    const { layer } = makeTestLayer(
      makeRpcLayer({
        fetchSolutions: ({ solutionsLanguage }) => {
          loadLanguages.push(solutionsLanguage);
          return Effect.succeed(loadedGameData.solutions);
        },
      })
    );
    return withActor(
      gameDataMachine,
      ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("ready"));

          yield* send({ type: "solutionsLanguageChanged", solutionsLanguage: "Pl" });
          yield* waitFor((current) => current.matches("ready") && loadLanguages.length >= 2);

          assert.deepEqual(loadLanguages, ["En", "Pl"]);
        }),
      { layer }
    );
  });

  it.effect("recovers from a load failure when the player retries", () => {
    let attempts = 0;
    const { layer } = makeTestLayer(
      makeRpcLayer({
        fetchSolutions: () => {
          attempts += 1;
          return attempts === 1 ? Effect.die(new Error("load failed")) : Effect.succeed(loadedGameData.solutions);
        },
      })
    );
    return withActor(
      gameDataMachine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          // Failure remembers which operation failed, so the retry can re-enter it
          yield* waitFor((current) => current.matches("failure"));
          assert.isTrue(snapshot().matches("failure"));

          yield* send({ type: "retryRequested" });
          yield* waitFor((current) => current.matches("ready"));

          assert.isTrue(snapshot().matches("ready"));
        }),
      { layer }
    );
  });

  it.effect("fails when solutions are empty", () => {
    const { layer } = makeTestLayer(
      makeRpcLayer({
        fetchSolutions: () => Effect.succeedSome([]),
      })
    );
    return withActor(
      gameDataMachine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("ready"));

          yield* send({ type: "nextWordRequested" });
          yield* waitFor((current) => current.matches("failure"));

          assert.isTrue(snapshot().matches("failure"));
        }),
      { layer }
    );
  });

  it.effect("retries the word selection when picking a word fails", () => {
    const { layer, calls } = makeTestLayer();
    const machine = gameDataMachine.provide({
      actors: { selectSecretWordActor: pickFailsOnce() },
    });
    return withActor(
      machine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("ready"));

          yield* send({ type: "nextWordRequested" });
          yield* waitFor((current) => current.matches("failure"));
          assert.isTrue(snapshot().matches("failure"));

          // The retry re-enters selection, not loading: the dictionary is still good
          yield* send({ type: "retryRequested" });
          yield* waitFor((current) => current.matches("ready") && calls.some((call) => call.startsWith("publishSecretWord")));

          assert.deepEqual(calls, ["publishGameData:some", "publishSecretWord:APPLE"]);
        }),
      { layer }
    );
  });

  it.effect("times out a hung load", () => {
    const { layer } = makeTestLayer(
      makeRpcLayer({
        fetchSolutions: () => Effect.never,
        fetchDictionary: () => Effect.never,
        fetchKeypad: () => Effect.never,
      })
    );
    return withActor(
      gameDataMachine,
      ({ waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* TestClock.adjust(GAME_DATA_TIMEOUT_MS);
          yield* waitFor((current) => current.matches("failure"));

          assert.isTrue(snapshot().matches("failure"));
        }),
      { layer }
    );
  });
});
