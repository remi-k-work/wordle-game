// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeRunSessionMachine } from "@/features/game/machines/run-session";
import { INITIAL_RUN_SESSION } from "@/features/game/machines/run-session/constants";
import { INITIAL_WORD_CHALLENGE } from "@/features/game/machines/word-challenge/constants";
import { makeEventSink, withActor } from "@/lib/__tests__/machine-harness";
import { makeCommandsStub } from "@/features/game/machines/__tests__/stubs";

// types
import type { EventFromLogic } from "xstate";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { RunResult } from "@/features/game/machines/run-session/models";
import type { makeHighScoreMachine } from "@/features/high-score/machines/high-score";

const makeTestMachine = () => {
  const { commands, calls: commandCalls } = makeCommandsStub();
  const highScoreSink = makeEventSink<EventFromLogic<ReturnType<typeof makeHighScoreMachine>>>();
  const runResult = Atom.make<Option.Option<RunResult>>(Option.none());

  const machine = makeRunSessionMachine({
    runResult,
    settingsSolutionsLanguage: Atom.make<SolutionsLanguage>("En"),
    highScoreSend: highScoreSink.atom,
    commands: () => commands,
    telemetryAttributes: Effect.succeed({ sessionId: "test-session", solutionsLanguage: "En" }),
  });

  return { machine, commandCalls, highScoreEvents: highScoreSink.events, runResult };
};

const RUN_ID = "00000000-0000-4000-8000-000000000000";

const activeRun = {
  ...INITIAL_RUN_SESSION(),
  runId: Option.some(RUN_ID),
  createdAt: Option.some(DateTime.makeUnsafe(0)),
};

const wordScore = { wordScore: 800, basePointsPerTurn: 200, speedMultiplier: 1, timeSeconds: 3 };

describe("runSessionMachine", () => {
  it.effect("restores a persisted active run between words", () => {
    const { machine } = makeTestMachine();
    return withActor(
      machine,
      ({ snapshot }) =>
        Effect.sync(() => {
          assert.isTrue(snapshot().matches({ active: "betweenWords" }));
        }),
      { input: activeRun }
    );
  });

  it.effect("classifies a session without a run id as inactive", () => {
    const { machine } = makeTestMachine();
    return withActor(
      machine,
      ({ snapshot }) =>
        Effect.sync(() => {
          assert.isTrue(snapshot().matches("inactive"));
        }),
      { input: INITIAL_RUN_SESSION() }
    );
  });

  it.effect("starts a new run, clears any prior finished run, and requests the first word", () => {
    const { machine, commandCalls, runResult } = makeTestMachine();
    return withActor(
      machine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* Atom.set(
            runResult,
            Option.some({
              runId: RUN_ID,
              createdAt: DateTime.makeUnsafe(0),
              finishedAt: DateTime.makeUnsafe(0),
              runScore: 100,
              streak: 1,
              deathReason: "Forfeit",
            })
          );

          yield* send({ type: "newRunStarted" });
          const current = snapshot();
          assert.isTrue(current.matches({ active: "playing" }));
          assert.isTrue(Option.isSome(current.context.runId));
          assert.isTrue(Option.isNone(yield* Atom.get(runResult)));
          assert.deepEqual(commandCalls, ["requestNextWord"]);
        }),
      { input: INITIAL_RUN_SESSION() }
    );
  });

  it.effect("only accepts nextWordRequested between words", () => {
    const { machine, commandCalls } = makeTestMachine();
    return withActor(
      machine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          // between words -> a word is now in progress
          yield* send({ type: "nextWordRequested" });
          assert.isTrue(snapshot().matches({ active: "playing" }));

          // a second request while a word is in progress is impossible and ignored
          yield* send({ type: "nextWordRequested" });
          assert.isTrue(snapshot().matches({ active: "playing" }));
          assert.deepEqual(commandCalls, ["requestNextWord"]);
        }),
      { input: activeRun }
    );
  });

  it.effect("banks a won word and waits between words", () => {
    const { machine, commandCalls } = makeTestMachine();
    return withActor(
      machine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "nextWordRequested" });

          yield* send({ type: "wordWon", wordScore });
          const current = snapshot();
          assert.isTrue(current.matches({ active: "betweenWords" }));
          assert.strictEqual(current.context.runScore, 900);
          assert.strictEqual(current.context.streak, 3);
          assert.deepEqual(commandCalls, ["requestNextWord", "endPuzzle"]);
        }),
      { input: { ...activeRun, runScore: 100, streak: 2 } }
    );
  });

  it.effect("ends the run on a lost word", () => {
    const { machine, commandCalls, highScoreEvents, runResult } = makeTestMachine();
    return withActor(
      machine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "nextWordRequested" });

          yield* send({ type: "wordLost" });
          assert.isTrue(snapshot().matches("inactive"));
          assert.deepEqual(commandCalls, ["requestNextWord", "endPuzzle"]);
          assert.deepEqual(highScoreEvents, [{ type: "runFinished", runScore: 0, streak: 0, solutionsLanguage: "En" }]);
          assert.deepEqual(
            Option.map(yield* Atom.get(runResult), (r) => r.deathReason),
            Option.some("Guesses")
          );
        }),
      { input: activeRun }
    );
  });

  it.effect("forfeits the active run", () => {
    const { machine, commandCalls, highScoreEvents, runResult } = makeTestMachine();
    return withActor(
      machine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "nextWordRequested" });

          yield* send({ type: "runForfeited", wordChallenge: INITIAL_WORD_CHALLENGE() });
          assert.isTrue(snapshot().matches("inactive"));
          assert.deepEqual(commandCalls, ["requestNextWord", "forfeitRun"]);
          assert.deepEqual(highScoreEvents, [{ type: "runFinished", runScore: 0, streak: 0, solutionsLanguage: "En" }]);
          assert.deepEqual(
            Option.map(yield* Atom.get(runResult), (r) => r.deathReason),
            Option.some("Forfeit")
          );
        }),
      { input: activeRun }
    );
  });

  it.effect("abandons the active run when the solutions language changes", () => {
    const { machine } = makeTestMachine();
    return withActor(
      machine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "nextWordRequested" });

          yield* send({ type: "solutionsLanguageChanged" });
          assert.isTrue(snapshot().matches("inactive"));
        }),
      { input: activeRun }
    );
  });

  it.effect("charges a hack that completes between words", () => {
    const { machine } = makeTestMachine();
    return withActor(
      machine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          // The word ended while the hack was applying: the run still owns the charge
          yield* send({ type: "runScoreSpent", amount: 120 });
          assert.strictEqual(snapshot().context.runScore, 380);

          // In progress charges behave the same
          yield* send({ type: "nextWordRequested" });
          yield* send({ type: "runScoreSpent", amount: 120 });
          assert.strictEqual(snapshot().context.runScore, 260);
        }),
      { input: { ...activeRun, runScore: 500 } }
    );
  });

  it.effect("ignores a charge when no run is active", () => {
    const { machine } = makeTestMachine();
    return withActor(
      machine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "runScoreSpent", amount: 120 });

          assert.isTrue(snapshot().matches("inactive"));
          assert.strictEqual(snapshot().context.runScore, 500);
        }),
      { input: { ...INITIAL_RUN_SESSION(), runScore: 500 } }
    );
  });
});
