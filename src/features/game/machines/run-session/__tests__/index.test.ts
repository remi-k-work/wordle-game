// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { createEffectActor } from "@xstate/effect";
import { sendAndAwait } from "@xstate/effect/test";
import { makeRunSessionMachine } from "@/features/game/machines/run-session";
import { INITIAL_RUN_SESSION } from "@/features/game/machines/run-session/constants";
import { INITIAL_WORD_CHALLENGE } from "@/features/game/machines/word-challenge/constants";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { freshMetricRegistry } from "@/features/telemetry/services/__tests__/fresh-metric-registry";

// types
import type { EventFromLogic } from "xstate";
import type { GameCommandsShape } from "@/features/game/machines/protocol";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { RunResult } from "@/features/game/machines/run-session/models";
import type { makeHighScoreMachine } from "@/features/high-score/machines/high-score";

const testLayer = Layer.mergeAll(AtomRegistry.layer, TelemetryTracker.layer, freshMetricRegistry);

const makeTestMachine = () => {
  const commandCalls: string[] = [];
  const highScoreEvents: Array<EventFromLogic<ReturnType<typeof makeHighScoreMachine>>> = [];
  const runResult = Atom.make<Option.Option<RunResult>>(Option.none());

  const commands: GameCommandsShape = {
    requestNextWord: Effect.sync(() => void commandCalls.push("requestNextWord")),
    endPuzzle: Effect.sync(() => void commandCalls.push("endPuzzle")),
    forfeitRun: Effect.sync(() => void commandCalls.push("forfeitRun")),
    applySolutionsLanguage: () => Effect.void,
    publishSecretWord: () => Effect.void,
    publishGameData: () => Effect.void,
  };

  const machine = makeRunSessionMachine({
    runResult,
    settingsSolutionsLanguage: Atom.make<SolutionsLanguage>("En"),
    highScoreSend: Atom.writable<unknown, EventFromLogic<ReturnType<typeof makeHighScoreMachine>>>(
      () => undefined,
      (_ctx, event) => void highScoreEvents.push(event)
    ),
    commands: () => commands,
    telemetryAttributes: Effect.succeed({ sessionId: "test-session", solutionsLanguage: "En" }),
  });

  return { machine, commandCalls, highScoreEvents, runResult };
};

const RUN_ID = "00000000-0000-4000-8000-000000000000";

const activeRun = {
  ...INITIAL_RUN_SESSION(),
  runId: Option.some(RUN_ID),
  createdAt: Option.some(DateTime.makeUnsafe(0)),
};

const wordScore = { wordScore: 800, basePointsPerTurn: 200, speedMultiplier: 1, timeSeconds: 3 };

describe("runSessionMachine", () => {
  it.effect("restores a persisted active run between words", () =>
    Effect.gen(function* () {
      const { machine } = makeTestMachine();
      const actor = yield* createEffectActor(machine, { input: activeRun });
      expect(actor.getSnapshot().matches({ active: "betweenWords" })).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("classifies a session without a run id as inactive", () =>
    Effect.gen(function* () {
      const { machine } = makeTestMachine();
      const actor = yield* createEffectActor(machine, { input: INITIAL_RUN_SESSION() });
      expect(actor.getSnapshot().matches("inactive")).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("starts a new run, clears any prior finished run, and requests the first word", () =>
    Effect.gen(function* () {
      const { machine, commandCalls, runResult } = makeTestMachine();
      yield* Atom.set(
        runResult,
        Option.some({ runId: RUN_ID, createdAt: DateTime.makeUnsafe(0), finishedAt: DateTime.makeUnsafe(0), runScore: 100, streak: 1, deathReason: "Forfeit" })
      );
      const actor = yield* createEffectActor(machine, { input: INITIAL_RUN_SESSION() });

      yield* sendAndAwait(actor, { type: "newRunStarted" });
      const snapshot = actor.getSnapshot();
      expect(snapshot.matches({ active: "playing" })).toBe(true);
      expect(Option.isSome(snapshot.context.runId)).toBe(true);
      expect(Option.isNone(yield* Atom.get(runResult))).toBe(true);
      expect(commandCalls).toEqual(["requestNextWord"]);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("only accepts nextWordRequested between words", () =>
    Effect.gen(function* () {
      const { machine, commandCalls } = makeTestMachine();
      const actor = yield* createEffectActor(machine, { input: activeRun });

      // between words -> a word is now in progress
      yield* sendAndAwait(actor, { type: "nextWordRequested" });
      expect(actor.getSnapshot().matches({ active: "playing" })).toBe(true);

      // a second request while a word is in progress is impossible and ignored
      yield* sendAndAwait(actor, { type: "nextWordRequested" });
      expect(actor.getSnapshot().matches({ active: "playing" })).toBe(true);
      expect(commandCalls).toEqual(["requestNextWord"]);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("banks a won word and waits between words", () =>
    Effect.gen(function* () {
      const { machine, commandCalls } = makeTestMachine();
      const actor = yield* createEffectActor(machine, { input: { ...activeRun, runScore: 100, streak: 2 } });
      yield* sendAndAwait(actor, { type: "nextWordRequested" });

      yield* sendAndAwait(actor, { type: "wordWon", wordScore });
      const snapshot = actor.getSnapshot();
      expect(snapshot.matches({ active: "betweenWords" })).toBe(true);
      expect(snapshot.context.runScore).toBe(900);
      expect(snapshot.context.streak).toBe(3);
      expect(commandCalls).toEqual(["requestNextWord", "endPuzzle"]);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("ends the run on a lost word", () =>
    Effect.gen(function* () {
      const { machine, commandCalls, highScoreEvents, runResult } = makeTestMachine();
      const actor = yield* createEffectActor(machine, { input: activeRun });
      yield* sendAndAwait(actor, { type: "nextWordRequested" });

      yield* sendAndAwait(actor, { type: "wordLost" });
      expect(actor.getSnapshot().matches("inactive")).toBe(true);
      expect(commandCalls).toEqual(["requestNextWord", "endPuzzle"]);
      expect(highScoreEvents).toEqual([{ type: "runFinished", runScore: 0, streak: 0, solutionsLanguage: "En" }]);
      expect(Option.map(yield* Atom.get(runResult), (r) => r.deathReason)).toEqual(Option.some("Guesses"));
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("forfeits the active run", () =>
    Effect.gen(function* () {
      const { machine, commandCalls, highScoreEvents, runResult } = makeTestMachine();
      const actor = yield* createEffectActor(machine, { input: activeRun });
      yield* sendAndAwait(actor, { type: "nextWordRequested" });

      yield* sendAndAwait(actor, { type: "runForfeited", wordChallenge: INITIAL_WORD_CHALLENGE() });
      expect(actor.getSnapshot().matches("inactive")).toBe(true);
      expect(commandCalls).toEqual(["requestNextWord", "forfeitRun"]);
      expect(highScoreEvents).toEqual([{ type: "runFinished", runScore: 0, streak: 0, solutionsLanguage: "En" }]);
      expect(Option.map(yield* Atom.get(runResult), (r) => r.deathReason)).toEqual(Option.some("Forfeit"));
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("abandons the active run when the solutions language changes", () =>
    Effect.gen(function* () {
      const { machine } = makeTestMachine();
      const actor = yield* createEffectActor(machine, { input: activeRun });
      yield* sendAndAwait(actor, { type: "nextWordRequested" });

      yield* sendAndAwait(actor, { type: "solutionsLanguageChanged" });
      expect(actor.getSnapshot().matches("inactive")).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("charges a hack that completes between words", () =>
    Effect.gen(function* () {
      const { machine } = makeTestMachine();
      const actor = yield* createEffectActor(machine, { input: { ...activeRun, runScore: 500 } });

      // The word ended while the hack was applying: the run still owns the charge
      yield* sendAndAwait(actor, { type: "runScoreSpent", amount: 120 });
      expect(actor.getSnapshot().context.runScore).toBe(380);

      // In progress charges behave the same
      yield* sendAndAwait(actor, { type: "nextWordRequested" });
      yield* sendAndAwait(actor, { type: "runScoreSpent", amount: 120 });
      expect(actor.getSnapshot().context.runScore).toBe(260);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("ignores a charge when no run is active", () =>
    Effect.gen(function* () {
      const { machine } = makeTestMachine();
      const actor = yield* createEffectActor(machine, { input: { ...INITIAL_RUN_SESSION(), runScore: 500 } });

      yield* sendAndAwait(actor, { type: "runScoreSpent", amount: 120 });

      expect(actor.getSnapshot().matches("inactive")).toBe(true);
      expect(actor.getSnapshot().context.runScore).toBe(500);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );
});
