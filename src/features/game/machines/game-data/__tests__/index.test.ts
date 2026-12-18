// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { createEffectLogic } from "@xstate/effect";
import { makeGameDataMachine } from "@/features/game/machines/game-data";
import { EmptySolutionsError } from "@/features/game/machines/game-data/errors";
import { RpcGameClient } from "@/features/game/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { withActor } from "@/lib/__tests__/machine-harness";
import { makeCommandsStub } from "@/features/game/machines/__tests__/stubs";

// types
import type { EffectSourceArgs } from "@xstate/effect";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { RpcClientFake } from "@/domain/__tests__/rpc-client-fake";
import type { GameDataDeps } from "@/features/game/machines/game-data";

// constants
import { GAME_DATA_TIMEOUT_MS } from "@/features/game/machines/game-data/constants";

// The real actors read `settingsSolutionsLanguage`, call `RpcGameClient`, and
// pick a word with `Random.choice`. Stubbing only `RpcGameClient` via
// `layerFake` exercises the machine, actions, and actors end to end.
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

// `selectSecretWordActor` is deterministic over `context.solutions` (no RPC),
// so only the word-selection retry-recovery test swaps it out to fail once.
const pickFailsOnce = () => {
  let attempts = 0;
  return createEffectLogic((_args: EffectSourceArgs<unknown>) => {
    attempts += 1;
    return attempts === 1 ? Effect.fail(new EmptySolutionsError({ reason: "empty" })) : Effect.succeed("APPLE");
  });
};

const makeTestDeps = () => {
  const loadedEvents: string[] = [];
  const chosenWords: string[] = [];
  const { commands } = makeCommandsStub();

  const deps: GameDataDeps = {
    settingsSolutionsLanguage: Atom.make<SolutionsLanguage>("En"),
    commands: () => ({
      ...commands,
      publishSecretWord: ({ theSecretWord }) => Effect.sync(() => void chosenWords.push(theSecretWord)),
      publishGameData: ({ dictionary }) => Effect.sync(() => void loadedEvents.push(Option.isSome(dictionary) ? "some" : "none")),
    }),
  };

  return { deps, loadedEvents, chosenWords };
};

describe("gameDataMachine", () => {
  it.effect("loads game data and becomes ready, notifying the word challenge", () => {
    const { deps, loadedEvents } = makeTestDeps();
    return withActor(
      makeGameDataMachine(deps),
      ({ waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("ready"));

          expect(Option.isSome(snapshot().context.solutions)).toBe(true);
          expect(loadedEvents).toEqual(["some"]);
        }),
      { layer: makeRpcLayer() }
    );
  });

  it.effect("picks a secret word on request and returns to ready", () => {
    const { deps, chosenWords } = makeTestDeps();
    return withActor(
      makeGameDataMachine(deps),
      ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("ready"));
          yield* send({ type: "nextWordRequested" });
          yield* waitFor((current) => current.matches("ready") && chosenWords.length > 0);

          expect(chosenWords).toEqual(["APPLE"]);
        }),
      { layer: makeRpcLayer() }
    );
  });

  it.effect("reloads for a new language when the solutions language changes", () => {
    const { deps } = makeTestDeps();
    const loadLanguages: SolutionsLanguage[] = [];
    return withActor(
      makeGameDataMachine(deps),
      ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("ready"));

          yield* send({ type: "solutionsLanguageChanged", solutionsLanguage: "Pl" });
          yield* waitFor((current) => current.matches("ready") && loadLanguages.length >= 2);

          expect(loadLanguages).toEqual(["En", "Pl"]);
        }),
      {
        layer: makeRpcLayer({
          fetchSolutions: ({ solutionsLanguage }) => {
            loadLanguages.push(solutionsLanguage);
            return Effect.succeed(loadedGameData.solutions);
          },
        }),
      }
    );
  });

  it.effect("recovers from a load failure when the player retries", () => {
    const { deps } = makeTestDeps();
    let attempts = 0;
    return withActor(
      makeGameDataMachine(deps),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          // Failure remembers which operation failed, so the retry can re-enter it
          yield* waitFor((current) => current.matches("failure"));
          expect(snapshot().matches("failure")).toBe(true);

          yield* send({ type: "retryRequested" });
          yield* waitFor((current) => current.matches("ready"));

          expect(snapshot().matches("ready")).toBe(true);
        }),
      {
        layer: makeRpcLayer({
          fetchSolutions: () => {
            attempts += 1;
            return attempts === 1 ? Effect.die(new Error("load failed")) : Effect.succeed(loadedGameData.solutions);
          },
        }),
      }
    );
  });

  it.effect("fails when solutions are empty", () => {
    const { deps } = makeTestDeps();
    return withActor(
      makeGameDataMachine(deps),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("ready"));

          yield* send({ type: "nextWordRequested" });
          yield* waitFor((current) => current.matches("failure"));

          expect(snapshot().matches("failure")).toBe(true);
        }),
      {
        layer: makeRpcLayer({
          fetchSolutions: () => Effect.succeedSome([]),
        }),
      }
    );
  });

  it.effect("retries the word selection when picking a word fails", () => {
    const { deps, chosenWords } = makeTestDeps();
    const machine = makeGameDataMachine(deps).provide({
      actors: { selectSecretWordActor: pickFailsOnce() },
    });
    return withActor(
      machine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("ready"));

          yield* send({ type: "nextWordRequested" });
          yield* waitFor((current) => current.matches("failure"));
          expect(snapshot().matches("failure")).toBe(true);

          // The retry re-enters selection, not loading: the dictionary is still good
          yield* send({ type: "retryRequested" });
          yield* waitFor((current) => current.matches("ready") && chosenWords.length > 0);

          expect(chosenWords).toEqual(["APPLE"]);
        }),
      { layer: makeRpcLayer() }
    );
  });

  it.effect("times out a hung load", () => {
    const { deps } = makeTestDeps();
    return withActor(
      makeGameDataMachine(deps),
      ({ waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* TestClock.adjust(GAME_DATA_TIMEOUT_MS);
          yield* waitFor((current) => current.matches("failure"));

          expect(snapshot().matches("failure")).toBe(true);
        }),
      {
        layer: makeRpcLayer({
          fetchSolutions: () => Effect.never,
          fetchDictionary: () => Effect.never,
          fetchKeypad: () => Effect.never,
        }),
      }
    );
  });
});
