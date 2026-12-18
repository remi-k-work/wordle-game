// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { createEffectActor, createEffectLogic, waitFor } from "@xstate/effect";
import { sendAndAwait } from "@xstate/effect/test";
import { makeOverdriveHacksMachine } from "@/features/overdrive-hacks/machines/overdrive-hacks";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { freshMetricRegistry } from "@/features/telemetry/services/__tests__/fresh-metric-registry";
import { overdriveHacksMachineDeps } from "./deps";

// types
import type { EventFromLogic } from "xstate";
import type { EffectSourceArgs } from "@xstate/effect";
import type { makeRunSessionMachine } from "@/features/game/machines/run-session";
import type { makeWordChallengeMachine } from "@/features/game/machines/word-challenge";
import type { OverdriveHackId } from "@/features/overdrive-hacks/domain/models";
import type { modalMachine } from "@/machines/modal";

// constants
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

// The hack actors do real RPC work; the hanging machine holds an applying state
// on purpose, while completion/failure tests stub only the actor outcome.
// Recording atoms observe dispatches from `actions.ts` across all three peer seams.
const wordChallengeEvents: Array<EventFromLogic<ReturnType<typeof makeWordChallengeMachine>>> = [];
const runSessionEvents: Array<EventFromLogic<ReturnType<typeof makeRunSessionMachine>>> = [];
const modalEvents: Array<EventFromLogic<typeof modalMachine>> = [];

const testLayer = Layer.mergeAll(AtomRegistry.layer, TelemetryTracker.layer, freshMetricRegistry);

const hang = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.never);

const baseMachine = makeOverdriveHacksMachine({
  ...overdriveHacksMachineDeps,
  wordChallengeSend: Atom.writable<unknown, EventFromLogic<ReturnType<typeof makeWordChallengeMachine>>>(
    () => undefined,
    (_ctx, event) => void wordChallengeEvents.push(event)
  ),
  runSessionSend: Atom.writable<unknown, EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>(
    () => undefined,
    (_ctx, event) => void runSessionEvents.push(event)
  ),
  modalSend: Atom.writable<unknown, EventFromLogic<typeof modalMachine>>(
    () => undefined,
    (_ctx, event) => void modalEvents.push(event)
  ),
});

const machine = baseMachine.provide({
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

  it.effect("syncs blocked letters and charges the run when an EMP hack completes", () =>
    Effect.gen(function* () {
      wordChallengeEvents.length = 0;
      runSessionEvents.length = 0;
      const empMachine = baseMachine.provide({
        actors: {
          applyEmpHackActor: createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.succeedSome(["Z", "X"])),
          applySonarHackActor: hang,
          applyOverrideHackActor: hang,
          fetchOverrideAudioActor: hang,
        },
      });
      const actor = yield* createEffectActor(empMachine);
      yield* sendAndAwait(actor, { type: "puzzleStarted" });

      yield* sendAndAwait(actor, { type: "hackRequested", overdriveHackId: "emp", runScore: 10_000 });
      yield* waitFor(actor, (current) => current.matches({ active: "ready" }) && runSessionEvents.length > 0);

      expect(wordChallengeEvents).toEqual([{ type: "blockedLettersChanged", blockedLetters: ["Z", "X"] }]);
      expect(runSessionEvents).toEqual([{ type: "runScoreSpent", amount: OVERDRIVE_HACK_COST("emp") }]);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("opens the override modal and charges the run on success, or recovers without charging on failure", () =>
    Effect.gen(function* () {
      runSessionEvents.length = 0;
      modalEvents.length = 0;
      const overrideOkMachine = baseMachine.provide({
        actors: {
          applyEmpHackActor: hang,
          applySonarHackActor: hang,
          applyOverrideHackActor: createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.succeedSome("clue")),
          fetchOverrideAudioActor: createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.succeedNone),
        },
      });
      const okActor = yield* createEffectActor(overrideOkMachine);
      yield* sendAndAwait(okActor, { type: "puzzleStarted" });
      yield* sendAndAwait(okActor, { type: "hackRequested", overdriveHackId: "override", runScore: 10_000 });
      yield* waitFor(okActor, (current) => current.matches({ active: "ready" }) && modalEvents.length > 0);

      expect(modalEvents).toEqual([{ type: "opened", modalType: "override-hack" }]);
      expect(runSessionEvents).toEqual([{ type: "runScoreSpent", amount: OVERDRIVE_HACK_COST("override") }]);

      runSessionEvents.length = 0;
      modalEvents.length = 0;
      const overrideFailMachine = baseMachine.provide({
        actors: {
          applyEmpHackActor: hang,
          applySonarHackActor: hang,
          applyOverrideHackActor: createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.die(new Error("boom"))),
          fetchOverrideAudioActor: hang,
        },
      });
      const failActor = yield* createEffectActor(overrideFailMachine);
      yield* sendAndAwait(failActor, { type: "puzzleStarted" });
      yield* sendAndAwait(failActor, { type: "hackRequested", overdriveHackId: "override", runScore: 10_000 });
      yield* waitFor(failActor, (current) => current.matches({ active: "ready" }) && modalEvents.length > 0);

      expect(modalEvents).toEqual([{ type: "opened", modalType: "override-hack" }]);
      expect(runSessionEvents).toEqual([]);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );
});
