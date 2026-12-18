// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { createEffectActor, createEffectLogic, waitFor } from "@xstate/effect";
import { sendAndAwait } from "@xstate/effect/test";
import { makeWordMetaMachine } from "@/features/game/machines/word-meta";
import { RpcGameClient } from "@/features/game/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";

// types
import type { RpcClientFake } from "@/domain/__tests__/rpc-client-fake";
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

// Only the four metadata procedures the machine calls are faked; any other call
// would fail loudly, so a stray dependency shows up as a test failure
const withClient = (fake: RpcClientFake<typeof RpcGameClient>) =>
  Layer.mergeAll(layerFake(RpcGameClient, fake), Layer.succeed(AtomRegistry.AtomRegistry, AtomRegistry.make()));

// Records which procedures ran and which language they were asked for, so the
// short-circuiting and the injected-selector seam are both observable
const calls: string[] = [];
const languages: SolutionsLanguage[] = [];

const RIDDLE_AUDIO: Uint8Array = new Uint8Array([1, 2, 3]);
const DEFINITION_AUDIO: Uint8Array = new Uint8Array([4, 5, 6]);

// A defect replaces an actor that should never fail; the machine treats actor
// errors as non-critical and falls back to `ready`
const die = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.die(new Error("metadata fetch failed")));
const hang = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.never);

describe("wordMetaMachine", () => {
  it.effect("waits for the secret word before loading any metadata", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(makeWordMetaMachine(deps()));

      yield* waitFor(actor, (current) => current.matches("awaitingTheSecretWord"));
      const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = actor.getSnapshot().context;

      expect(Option.isNone(theRiddle)).toBe(true);
      expect(Option.isNone(wordDefinition)).toBe(true);
      expect(Option.isNone(theRiddleAudio)).toBe(true);
      expect(Option.isNone(wordDefinitionAudio)).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(withClient({})))
  );

  it.effect("loads the riddle, definition, and both audio clips, then becomes ready", () =>
    Effect.gen(function* () {
      calls.length = 0;
      languages.length = 0;

      const actor = yield* createEffectActor(makeWordMetaMachine(deps("Pl")));
      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "APPLE" });
      yield* waitFor(actor, (current) => current.matches("ready"));

      const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = actor.getSnapshot().context;
      expect(Option.getOrThrow(theRiddle)).toBe("A red fruit");
      expect(Option.getOrThrow(wordDefinition)).toBe("A pomaceous fruit");
      expect(Option.getOrThrow(theRiddleAudio)).toEqual(RIDDLE_AUDIO);
      expect(Option.getOrThrow(wordDefinitionAudio)).toEqual(DEFINITION_AUDIO);

      expect([...calls].sort()).toEqual(["fetchDefinition", "fetchRiddle", "fetchRiddleAudio", "fetchWordDefinitionAudio"]);
      expect(languages).toEqual(["Pl", "Pl", "Pl", "Pl"]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        withClient({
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
      )
    )
  );

  it.effect("skips the audio fetch when the word has no riddle", () =>
    Effect.gen(function* () {
      calls.length = 0;

      const actor = yield* createEffectActor(makeWordMetaMachine(deps()));
      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "APPLE" });
      yield* waitFor(actor, (current) => current.matches("ready"));

      const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = actor.getSnapshot().context;
      expect(Option.isNone(theRiddle)).toBe(true);
      expect(Option.getOrThrow(wordDefinition)).toBe("A pomaceous fruit");
      expect(Option.isNone(theRiddleAudio)).toBe(true);
      expect(Option.getOrThrow(wordDefinitionAudio)).toEqual(DEFINITION_AUDIO);

      expect(calls).not.toContain("fetchRiddleAudio");
      expect(calls).toContain("fetchWordDefinitionAudio");
    }).pipe(
      Effect.scoped,
      Effect.provide(
        withClient({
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
      )
    )
  );

  it.effect("falls back to ready when metadata loading fails", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(makeWordMetaMachine(deps()).provide({ actors: { onLoadingActor: die } }));
      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "APPLE" });
      yield* waitFor(actor, (current) => current.matches("ready"));

      const { theRiddle, wordDefinition } = actor.getSnapshot().context;
      expect(Option.isNone(theRiddle)).toBe(true);
      expect(Option.isNone(wordDefinition)).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(withClient({})))
  );

  it.effect("falls back to ready when the audio fetch fails, keeping the text metadata", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(makeWordMetaMachine(deps()).provide({ actors: { fetchAudioActor: die } }));
      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "APPLE" });
      yield* waitFor(actor, (current) => current.matches("ready"));

      const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = actor.getSnapshot().context;
      expect(Option.getOrThrow(theRiddle)).toBe("A red fruit");
      expect(Option.getOrThrow(wordDefinition)).toBe("A pomaceous fruit");
      expect(Option.isNone(theRiddleAudio)).toBe(true);
      expect(Option.isNone(wordDefinitionAudio)).toBe(true);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        withClient({
          fetchRiddle: () => Effect.succeedSome("A red fruit"),
          fetchDefinition: () => Effect.succeedSome("A pomaceous fruit"),
        })
      )
    )
  );

  it.effect("reloads the metadata when a new secret word is picked", () =>
    Effect.gen(function* () {
      calls.length = 0;

      const actor = yield* createEffectActor(makeWordMetaMachine(deps()));
      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "APPLE" });
      yield* waitFor(actor, (current) => current.matches("ready") && Option.isSome(current.context.theRiddle));

      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "BRAVE" });
      yield* waitFor(actor, (current) => current.matches("ready") && Option.getOrNull(current.context.theRiddle) === "riddle:BRAVE");

      const { theRiddle, wordDefinition } = actor.getSnapshot().context;
      expect(Option.getOrThrow(theRiddle)).toBe("riddle:BRAVE");
      expect(Option.getOrThrow(wordDefinition)).toBe("definition:BRAVE");
      expect(calls.filter((call) => call === "fetchRiddle")).toHaveLength(2);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        withClient({
          fetchRiddle: ({ theSecretWord }) => {
            calls.push("fetchRiddle");
            return Effect.succeedSome(`riddle:${theSecretWord}`);
          },
          fetchDefinition: ({ theSecretWord }) => {
            calls.push("fetchDefinition");
            return Effect.succeedSome(`definition:${theSecretWord}`);
          },
        })
      )
    )
  );

  it.effect("resets to awaiting the secret word and clears the metadata", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(makeWordMetaMachine(deps()));
      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "APPLE" });
      yield* waitFor(actor, (current) => current.matches("ready"));

      yield* sendAndAwait(actor, { type: "resetRequested" });
      yield* waitFor(actor, (current) => current.matches("awaitingTheSecretWord"));

      const { theRiddle, wordDefinition, theRiddleAudio, wordDefinitionAudio } = actor.getSnapshot().context;
      expect(Option.isNone(theRiddle)).toBe(true);
      expect(Option.isNone(wordDefinition)).toBe(true);
      expect(Option.isNone(theRiddleAudio)).toBe(true);
      expect(Option.isNone(wordDefinitionAudio)).toBe(true);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        withClient({
          fetchRiddle: () => Effect.succeedSome("A red fruit"),
          fetchDefinition: () => Effect.succeedSome("A pomaceous fruit"),
        })
      )
    )
  );

  it.effect("cancels an in-flight load when a reset is requested", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(makeWordMetaMachine(deps()).provide({ actors: { onLoadingActor: hang } }));
      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "APPLE" });
      yield* waitFor(actor, (current) => current.matches("loading"));

      yield* sendAndAwait(actor, { type: "resetRequested" });
      yield* waitFor(actor, (current) => current.matches("awaitingTheSecretWord"));

      expect(actor.getSnapshot().matches("awaitingTheSecretWord")).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(withClient({})))
  );
});
