// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { createEffectLogic } from "@xstate/effect";
import { makeWordMetaMachine } from "@/features/game/machines/word-meta";
import { RpcGameClient } from "@/features/game/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { hangLogic, withActor } from "@/lib/__tests__/machine-harness";

// types
import type { EffectSourceArgs } from "@xstate/effect";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { WordMetaDeps } from "@/features/game/machines/word-meta";

// The metadata actors read the injected settings selector and the game RPC
// client. These tests inject a fixed language and a content fake, so the real
// actor logic runs end to end (including the independent riddle/definition and
// audio fetches) without a settings machine or the network.
const deps = (language: SolutionsLanguage = "En"): WordMetaDeps => ({
  settingsSolutionsLanguage: Atom.make<SolutionsLanguage>(language),
});

const RIDDLE_AUDIO: Uint8Array = new Uint8Array([1, 2, 3]);
const DEFINITION_AUDIO: Uint8Array = new Uint8Array([4, 5, 6]);

// A defect replaces an actor that should never fail; the machine treats actor
// errors as non-critical and falls back to `ready`
const die = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.die(new Error("metadata fetch failed")));

describe("wordMetaMachine", () => {
  it.effect("waits for the secret word before loading any metadata", () =>
    withActor(
      makeWordMetaMachine(deps()),
      ({ waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("awaitingTheSecretWord"));
          const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = snapshot().context;

          expect(Option.isNone(theRiddle)).toBe(true);
          expect(Option.isNone(wordDefinition)).toBe(true);
          expect(Option.isNone(theRiddleAudio)).toBe(true);
          expect(Option.isNone(wordDefinitionAudio)).toBe(true);
        }),
      { layer: layerFake(RpcGameClient, {}) }
    )
  );

  it.effect("loads the riddle, definition, and both audio clips, then becomes ready", () => {
    const calls: string[] = [];
    const languages: SolutionsLanguage[] = [];
    return withActor(
      makeWordMetaMachine(deps("Pl")),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready"));

          const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = snapshot().context;
          expect(Option.getOrThrow(theRiddle)).toBe("A red fruit");
          expect(Option.getOrThrow(wordDefinition)).toBe("A pomaceous fruit");
          expect(Option.getOrThrow(theRiddleAudio)).toEqual(RIDDLE_AUDIO);
          expect(Option.getOrThrow(wordDefinitionAudio)).toEqual(DEFINITION_AUDIO);

          expect([...calls].sort()).toEqual(["fetchDefinition", "fetchRiddle", "fetchRiddleAudio", "fetchWordDefinitionAudio"]);
          expect(languages).toEqual(["Pl", "Pl", "Pl", "Pl"]);
        }),
      {
        layer: layerFake(RpcGameClient, {
          fetchRiddle: (payload) => {
            calls.push("fetchRiddle");
            languages.push(payload.solutionsLanguage);
            return Effect.succeedSome("A red fruit");
          },
          fetchDefinition: (payload) => {
            calls.push("fetchDefinition");
            languages.push(payload.solutionsLanguage);
            return Effect.succeedSome("A pomaceous fruit");
          },
          fetchRiddleAudio: (payload) => {
            calls.push("fetchRiddleAudio");
            languages.push(payload.solutionsLanguage);
            return Effect.succeedSome(RIDDLE_AUDIO);
          },
          fetchWordDefinitionAudio: (payload) => {
            calls.push("fetchWordDefinitionAudio");
            languages.push(payload.solutionsLanguage);
            return Effect.succeedSome(DEFINITION_AUDIO);
          },
        }),
      }
    );
  });

  it.effect("skips the audio fetch when the word has no riddle", () => {
    const calls: string[] = [];
    return withActor(
      makeWordMetaMachine(deps()),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready"));

          const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = snapshot().context;
          expect(Option.isNone(theRiddle)).toBe(true);
          expect(Option.getOrThrow(wordDefinition)).toBe("A pomaceous fruit");
          expect(Option.isNone(theRiddleAudio)).toBe(true);
          expect(Option.getOrThrow(wordDefinitionAudio)).toEqual(DEFINITION_AUDIO);

          expect(calls).not.toContain("fetchRiddleAudio");
          expect(calls).toContain("fetchWordDefinitionAudio");
        }),
      {
        layer: layerFake(RpcGameClient, {
          fetchRiddle: () => {
            calls.push("fetchRiddle");
            return Effect.succeedNone;
          },
          fetchDefinition: () => {
            calls.push("fetchDefinition");
            return Effect.succeedSome("A pomaceous fruit");
          },
          fetchRiddleAudio: () => {
            calls.push("fetchRiddleAudio");
            return Effect.succeedSome(RIDDLE_AUDIO);
          },
          fetchWordDefinitionAudio: () => {
            calls.push("fetchWordDefinitionAudio");
            return Effect.succeedSome(DEFINITION_AUDIO);
          },
        }),
      }
    );
  });

  it.effect("falls back to ready when metadata loading fails", () =>
    withActor(
      makeWordMetaMachine(deps()).provide({ actors: { onLoadingActor: die } }),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready"));

          const { theRiddle, wordDefinition } = snapshot().context;
          expect(Option.isNone(theRiddle)).toBe(true);
          expect(Option.isNone(wordDefinition)).toBe(true);
        }),
      { layer: layerFake(RpcGameClient, {}) }
    )
  );

  it.effect("falls back to ready when the audio fetch fails, keeping the text metadata", () =>
    withActor(
      makeWordMetaMachine(deps()).provide({ actors: { fetchAudioActor: die } }),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready"));

          const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = snapshot().context;
          expect(Option.getOrThrow(theRiddle)).toBe("A red fruit");
          expect(Option.getOrThrow(wordDefinition)).toBe("A pomaceous fruit");
          expect(Option.isNone(theRiddleAudio)).toBe(true);
          expect(Option.isNone(wordDefinitionAudio)).toBe(true);
        }),
      {
        layer: layerFake(RpcGameClient, {
          fetchRiddle: () => Effect.succeedSome("A red fruit"),
          fetchDefinition: () => Effect.succeedSome("A pomaceous fruit"),
        }),
      }
    )
  );

  it.effect("reloads the metadata when a new secret word is picked", () => {
    const calls: string[] = [];
    return withActor(
      makeWordMetaMachine(deps()),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready") && Option.isSome(current.context.theRiddle));

          yield* send({ type: "secretWordPicked", theSecretWord: "BRAVE" });
          yield* waitFor((current) => current.matches("ready") && Option.getOrNull(current.context.theRiddle) === "riddle:BRAVE");

          const { theRiddle, wordDefinition } = snapshot().context;
          expect(Option.getOrThrow(theRiddle)).toBe("riddle:BRAVE");
          expect(Option.getOrThrow(wordDefinition)).toBe("definition:BRAVE");
          expect(calls.filter((call) => call === "fetchRiddle")).toHaveLength(2);
        }),
      {
        layer: layerFake(RpcGameClient, {
          fetchRiddle: ({ theSecretWord }) => {
            calls.push("fetchRiddle");
            return Effect.succeedSome(`riddle:${theSecretWord}`);
          },
          fetchDefinition: ({ theSecretWord }) => {
            calls.push("fetchDefinition");
            return Effect.succeedSome(`definition:${theSecretWord}`);
          },
        }),
      }
    );
  });

  it.effect("resets to awaiting the secret word and clears the metadata", () =>
    withActor(
      makeWordMetaMachine(deps()),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready"));

          yield* send({ type: "resetRequested" });
          yield* waitFor((current) => current.matches("awaitingTheSecretWord"));

          const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = snapshot().context;
          expect(Option.isNone(theRiddle)).toBe(true);
          expect(Option.isNone(wordDefinition)).toBe(true);
          expect(Option.isNone(theRiddleAudio)).toBe(true);
          expect(Option.isNone(wordDefinitionAudio)).toBe(true);
        }),
      {
        layer: layerFake(RpcGameClient, {
          fetchRiddle: () => Effect.succeedSome("A red fruit"),
          fetchDefinition: () => Effect.succeedSome("A pomaceous fruit"),
        }),
      }
    )
  );

  it.effect("cancels an in-flight load when a reset is requested", () =>
    withActor(
      makeWordMetaMachine(deps()).provide({ actors: { onLoadingActor: hangLogic } }),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("loading"));

          yield* send({ type: "resetRequested" });
          yield* waitFor((current) => current.matches("awaitingTheSecretWord"));

          expect(snapshot().matches("awaitingTheSecretWord")).toBe(true);
        }),
      { layer: layerFake(RpcGameClient, {}) }
    )
  );
});
