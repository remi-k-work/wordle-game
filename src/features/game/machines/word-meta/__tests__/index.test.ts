import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { createEffectLogic } from "@xstate/effect";
import { wordMetaMachine } from "@/features/game/machines/word-meta";
import { RpcGameClient } from "@/features/game/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { hangLogic, withActor } from "@/lib/__tests__/machine-harness";
import { makeGameSettingsPeerFake } from "@/features/game/machines/__tests__/peer-fakes";
import type { EffectSourceArgs } from "@xstate/effect";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { RpcClientLayer } from "@/domain/__tests__/rpc-client-fake";

const RIDDLE_AUDIO: Uint8Array = new Uint8Array([1, 2, 3]);
const DEFINITION_AUDIO: Uint8Array = new Uint8Array([4, 5, 6]);

const die = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.die(new Error("metadata fetch failed")));

const makeLayer = (language: SolutionsLanguage = "En", rpc: RpcClientLayer<typeof RpcGameClient> = layerFake(RpcGameClient, {})) =>
  Layer.mergeAll(makeGameSettingsPeerFake({ solutionsLanguage: language }).layer, rpc);

describe("wordMetaMachine", () => {
  it.effect("waits for the secret word before loading any metadata", () =>
    withActor(
      wordMetaMachine,
      ({ waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* waitFor((current) => current.matches("awaitingTheSecretWord"));
          const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = snapshot().context;

          assert.isTrue(Option.isNone(theRiddle));
          assert.isTrue(Option.isNone(wordDefinition));
          assert.isTrue(Option.isNone(theRiddleAudio));
          assert.isTrue(Option.isNone(wordDefinitionAudio));
        }),
      { layer: makeLayer() }
    )
  );

  it.effect("loads the riddle, definition, and both audio clips, then becomes ready", () => {
    const calls: string[] = [];
    const languages: SolutionsLanguage[] = [];
    return withActor(
      wordMetaMachine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready"));

          const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = snapshot().context;
          assert.strictEqual(Option.getOrThrow(theRiddle), "A red fruit");
          assert.strictEqual(Option.getOrThrow(wordDefinition), "A pomaceous fruit");
          assert.deepEqual(Option.getOrThrow(theRiddleAudio), RIDDLE_AUDIO);
          assert.deepEqual(Option.getOrThrow(wordDefinitionAudio), DEFINITION_AUDIO);

          assert.deepEqual([...calls].sort(), ["fetchDefinition", "fetchRiddle", "fetchRiddleAudio", "fetchWordDefinitionAudio"]);
          assert.deepEqual(languages, ["Pl", "Pl", "Pl", "Pl"]);
        }),
      {
        layer: makeLayer(
          "Pl",
          layerFake(RpcGameClient, {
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
          })
        ),
      }
    );
  });

  it.effect("skips the audio fetch when the word has no riddle", () => {
    const calls: string[] = [];
    return withActor(
      wordMetaMachine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready"));

          const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = snapshot().context;
          assert.isTrue(Option.isNone(theRiddle));
          assert.strictEqual(Option.getOrThrow(wordDefinition), "A pomaceous fruit");
          assert.isTrue(Option.isNone(theRiddleAudio));
          assert.deepEqual(Option.getOrThrow(wordDefinitionAudio), DEFINITION_AUDIO);

          assert.notInclude(calls, "fetchRiddleAudio");
          assert.include(calls, "fetchWordDefinitionAudio");
        }),
      {
        layer: makeLayer(
          "En",
          layerFake(RpcGameClient, {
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
          })
        ),
      }
    );
  });

  it.effect("falls back to ready when metadata loading fails", () =>
    withActor(
      wordMetaMachine.provide({ actors: { onLoadingActor: die } }),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready"));

          const { theRiddle, wordDefinition } = snapshot().context;
          assert.isTrue(Option.isNone(theRiddle));
          assert.isTrue(Option.isNone(wordDefinition));
        }),
      { layer: makeLayer() }
    )
  );

  it.effect("falls back to ready when the audio fetch fails, keeping the text metadata", () =>
    withActor(
      wordMetaMachine.provide({ actors: { fetchAudioActor: die } }),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready"));

          const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = snapshot().context;
          assert.strictEqual(Option.getOrThrow(theRiddle), "A red fruit");
          assert.strictEqual(Option.getOrThrow(wordDefinition), "A pomaceous fruit");
          assert.isTrue(Option.isNone(theRiddleAudio));
          assert.isTrue(Option.isNone(wordDefinitionAudio));
        }),
      {
        layer: makeLayer(
          "En",
          layerFake(RpcGameClient, {
            fetchRiddle: () => Effect.succeedSome("A red fruit"),
            fetchDefinition: () => Effect.succeedSome("A pomaceous fruit"),
          })
        ),
      }
    )
  );

  it.effect("reloads the metadata when a new secret word is picked", () => {
    const calls: string[] = [];
    return withActor(
      wordMetaMachine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready") && Option.isSome(current.context.theRiddle));

          yield* send({ type: "secretWordPicked", theSecretWord: "BRAVE" });
          yield* waitFor((current) => current.matches("ready") && Option.getOrNull(current.context.theRiddle) === "riddle:BRAVE");

          const { theRiddle, wordDefinition } = snapshot().context;
          assert.strictEqual(Option.getOrThrow(theRiddle), "riddle:BRAVE");
          assert.strictEqual(Option.getOrThrow(wordDefinition), "definition:BRAVE");
          assert.lengthOf(
            calls.filter((call) => call === "fetchRiddle"),
            2
          );
        }),
      {
        layer: makeLayer(
          "En",
          layerFake(RpcGameClient, {
            fetchRiddle: ({ theSecretWord }) => {
              calls.push("fetchRiddle");
              return Effect.succeedSome(`riddle:${theSecretWord}`);
            },
            fetchDefinition: ({ theSecretWord }) => {
              calls.push("fetchDefinition");
              return Effect.succeedSome(`definition:${theSecretWord}`);
            },
          })
        ),
      }
    );
  });

  it.effect("resets to awaiting the secret word and clears the metadata", () =>
    withActor(
      wordMetaMachine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("ready"));

          yield* send({ type: "resetRequested" });
          yield* waitFor((current) => current.matches("awaitingTheSecretWord"));

          const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = snapshot().context;
          assert.isTrue(Option.isNone(theRiddle));
          assert.isTrue(Option.isNone(wordDefinition));
          assert.isTrue(Option.isNone(theRiddleAudio));
          assert.isTrue(Option.isNone(wordDefinitionAudio));
        }),
      {
        layer: makeLayer(
          "En",
          layerFake(RpcGameClient, {
            fetchRiddle: () => Effect.succeedSome("A red fruit"),
            fetchDefinition: () => Effect.succeedSome("A pomaceous fruit"),
          })
        ),
      }
    )
  );

  it.effect("cancels an in-flight load when a reset is requested", () =>
    withActor(
      wordMetaMachine.provide({ actors: { onLoadingActor: hangLogic } }),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
          yield* waitFor((current) => current.matches("loading"));

          yield* send({ type: "resetRequested" });
          yield* waitFor((current) => current.matches("awaitingTheSecretWord"));

          assert.isTrue(snapshot().matches("awaitingTheSecretWord"));
        }),
      { layer: makeLayer() }
    )
  );
});
