// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { createEffectLogic } from "@xstate/effect";
import { makeGameDataMachine } from "@/features/game/machines/game-data";
import { EmptySolutionsError } from "@/features/game/machines/game-data/errors";
import { hangLogic, withActor } from "@/lib/__tests__/machine-harness";
import { makeCommandsStub } from "@/features/game/machines/__tests__/stubs";

// types
import type { EffectSourceArgs } from "@xstate/effect";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { GameDataDeps } from "@/features/game/machines/game-data";

// The loading/selecting actors do real RPC work; these tests stub only those
// actors (and timeout delay) while exercising the machine's real actions.
const loadedGameData = {
  solutions: Option.some(["APPLE"]),
  dictionary: Option.some(HashSet.fromIterable(["APPLE"])),
  keypad: Option.some(["A", "P", "L", "E"]),
};

const pickWord = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.succeed("APPLE"));

// Fails the first attempt and succeeds the second, so a retry has something to
// recover from; each test creates its own instance, so the counters are fresh.
// The load stub dies rather than raising a typed error: `onLoadingActor`'s error
// union is the RPC client's, and a defect still reaches the machine's `onError`.
const loadFailsOnce = () => {
  let attempts = 0;
  return createEffectLogic((_args: EffectSourceArgs<unknown>): Effect.Effect<typeof loadedGameData> => {
    attempts += 1;
    return attempts === 1 ? Effect.die(new Error("load failed")) : Effect.succeed(loadedGameData);
  });
};

const pickFailsOnce = () => {
  let attempts = 0;
  return createEffectLogic((_args: EffectSourceArgs<unknown>) => {
    attempts += 1;
    return attempts === 1 ? Effect.fail(new EmptySolutionsError({ reason: "empty" })) : Effect.succeed("APPLE");
  });
};

const makeTestSetup = () => {
  const loadLanguages: string[] = [];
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

  const loadOk = createEffectLogic(({ input }: EffectSourceArgs<{ requestedLanguage?: SolutionsLanguage }>) =>
    Effect.sync(() => void loadLanguages.push(input.requestedLanguage ?? "En")).pipe(Effect.as(loadedGameData))
  );

  const machine = makeGameDataMachine(deps).provide({
    actors: { onLoadingActor: loadOk, selectSecretWordActor: pickWord },
  });

  return { deps, loadOk, machine, loadLanguages, loadedEvents, chosenWords };
};

describe("gameDataMachine", () => {
  it.effect("loads game data and becomes ready, notifying the word challenge", () => {
    const { machine, loadedEvents } = makeTestSetup();
    return withActor(machine, ({ waitFor, snapshot }) =>
      Effect.gen(function* () {
        yield* waitFor((current) => current.matches("ready"));

        expect(Option.isSome(snapshot().context.solutions)).toBe(true);
        expect(loadedEvents).toEqual(["some"]);
      })
    );
  });

  it.effect("picks a secret word on request and returns to ready", () => {
    const { machine, chosenWords } = makeTestSetup();
    return withActor(machine, ({ send, waitFor }) =>
      Effect.gen(function* () {
        yield* waitFor((current) => current.matches("ready"));
        yield* send({ type: "nextWordRequested" });
        yield* waitFor((current) => current.matches("ready") && chosenWords.length > 0);

        expect(chosenWords).toEqual(["APPLE"]);
      })
    );
  });

  it.effect("reloads for a new language when the solutions language changes", () => {
    const { machine, loadLanguages } = makeTestSetup();
    return withActor(machine, ({ send, waitFor }) =>
      Effect.gen(function* () {
        yield* waitFor((current) => current.matches("ready"));

        yield* send({ type: "solutionsLanguageChanged", solutionsLanguage: "Pl" });
        yield* waitFor((current) => current.matches("ready") && loadLanguages.length >= 2);

        expect(loadLanguages).toEqual(["En", "Pl"]);
      })
    );
  });

  it.effect("recovers from a load failure when the player retries", () => {
    const { deps } = makeTestSetup();
    const machine = makeGameDataMachine(deps).provide({
      actors: { onLoadingActor: loadFailsOnce(), selectSecretWordActor: pickWord },
    });
    return withActor(machine, ({ send, waitFor, snapshot }) =>
      Effect.gen(function* () {
        // Failure remembers which operation failed, so the retry can re-enter it
        yield* waitFor((current) => current.matches("failure"));
        expect(snapshot().matches("failure")).toBe(true);

        yield* send({ type: "retryRequested" });
        yield* waitFor((current) => current.matches("ready"));

        expect(snapshot().matches("ready")).toBe(true);
      })
    );
  });

  it.effect("retries the word selection when picking a word fails", () => {
    const { deps, loadOk, chosenWords } = makeTestSetup();
    const machine = makeGameDataMachine(deps).provide({
      actors: { onLoadingActor: loadOk, selectSecretWordActor: pickFailsOnce() },
    });
    return withActor(machine, ({ send, waitFor, snapshot }) =>
      Effect.gen(function* () {
        yield* waitFor((current) => current.matches("ready"));

        yield* send({ type: "nextWordRequested" });
        yield* waitFor((current) => current.matches("failure"));
        expect(snapshot().matches("failure")).toBe(true);

        // The retry re-enters selection, not loading: the dictionary is still good
        yield* send({ type: "retryRequested" });
        yield* waitFor((current) => current.matches("ready") && chosenWords.length > 0);

        expect(chosenWords).toEqual(["APPLE"]);
      })
    );
  });

  it.effect("times out a hung load", () => {
    const { deps } = makeTestSetup();
    // A zero delay turns the deadline into "the next tick", so a hung actor reaches
    // `failure` without the test waiting on the real 30s timeout
    const timedOutMachine = makeGameDataMachine(deps).provide({
      delays: { gameDataTimeout: 0 },
      actors: { onLoadingActor: hangLogic, selectSecretWordActor: pickWord },
    });
    return withActor(timedOutMachine, ({ waitFor, snapshot }) =>
      Effect.gen(function* () {
        yield* waitFor((current) => current.matches("failure"));
        expect(snapshot().matches("failure")).toBe(true);
      })
    );
  });
});
