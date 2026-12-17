// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { createEffectActor, createEffectLogic } from "@xstate/effect";
import { sendAndAwait } from "@xstate/effect/test";
import { makeOverdriveHacksMachine } from "@/features/overdrive-hacks/machines/overdrive-hacks";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { overdriveHacksMachineDeps } from "./deps";

// types
import type { EventFromLogic } from "xstate";
import type { EffectSourceArgs } from "@xstate/effect";
import type { makeWordChallengeMachine } from "@/features/game/machines/word-challenge";
import type { OverdriveHackId } from "@/features/overdrive-hacks/domain/models";

// constants
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

// The hack actors do real RPC work; these tests never let one finish, so a
// never-resolving Effect holds the machine in an applying state on purpose.
// `wordChallengeSend` records dispatches from the real `syncBlockedLetters` action.
const wordChallengeEvents: Array<EventFromLogic<ReturnType<typeof makeWordChallengeMachine>>> = [];

const testLayer = Layer.merge(AtomRegistry.layer, TelemetryTracker.layerTest);

const hang = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.never);

const machine = makeOverdriveHacksMachine({
  ...overdriveHacksMachineDeps,
  wordChallengeSend: Atom.writable<unknown, EventFromLogic<ReturnType<typeof makeWordChallengeMachine>>>(
    () => undefined,
    (_ctx, event) => void wordChallengeEvents.push(event)
  ),
}).provide({
  actors: {
    applyEmpHackActor: hang,
    applySonarHackActor: hang,
    applyOverrideHackActor: hang,
    fetchOverrideAudioActor: hang,
  },
});

describe("overdriveHacksMachine", () => {
  it.effect("clears the keyboard block list when a puzzle ends", () =>
    Effect.gen(function* () {
      wordChallengeEvents.length = 0;
      const actor = yield* createEffectActor(machine);

      yield* sendAndAwait(actor, { type: "puzzleStarted" });
      yield* sendAndAwait(actor, { type: "puzzleEnded" });

      expect(wordChallengeEvents).toEqual([{ type: "blockedLettersChanged", blockedLetters: [] }]);
      expect(actor.getSnapshot().matches("idle")).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("clears the keyboard block list when the solutions language changes", () =>
    Effect.gen(function* () {
      wordChallengeEvents.length = 0;
      const actor = yield* createEffectActor(machine);

      yield* sendAndAwait(actor, { type: "puzzleStarted" });
      yield* sendAndAwait(actor, { type: "solutionsLanguageChanged" });

      expect(wordChallengeEvents).toEqual([{ type: "blockedLettersChanged", blockedLetters: [] }]);
      expect(actor.getSnapshot().matches("idle")).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("refuses an unaffordable hack", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(machine);
      yield* sendAndAwait(actor, { type: "puzzleStarted" });

      yield* sendAndAwait(actor, { type: "hackRequested", overdriveHackId: "emp", runScore: 0 });
      expect(actor.getSnapshot().matches({ active: "ready" })).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("accepts a hack the run can afford", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(machine);
      yield* sendAndAwait(actor, { type: "puzzleStarted" });

      yield* sendAndAwait(actor, { type: "hackRequested", overdriveHackId: "emp", runScore: OVERDRIVE_HACK_COST("emp") });
      expect(actor.getSnapshot().matches({ active: "applyingEmpHack" })).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("refuses a second hack while one is applying", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(machine);
      yield* sendAndAwait(actor, { type: "puzzleStarted" });

      yield* sendAndAwait(actor, { type: "hackRequested", overdriveHackId: "emp", runScore: 10_000 });
      expect(actor.getSnapshot().matches({ active: "applyingEmpHack" })).toBe(true);

      // No concurrent hacks: a request while applying is ignored
      yield* sendAndAwait(actor, { type: "hackRequested", overdriveHackId: "sonar", runScore: 10_000 });
      expect(actor.getSnapshot().matches({ active: "applyingEmpHack" })).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("rejects an unrecognized hack and stays ready", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(machine);
      yield* sendAndAwait(actor, { type: "puzzleStarted" });

      // An unknown id has no cost, so the affordability guard rejects it before
      // classification; the machine never leaves `ready`
      yield* sendAndAwait(actor, { type: "hackRequested", overdriveHackId: "unknown" as OverdriveHackId, runScore: 10_000 });
      expect(actor.getSnapshot().matches({ active: "ready" })).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );
});
