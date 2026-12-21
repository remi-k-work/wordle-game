import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Layer, Option } from "effect";
import { Atom } from "effect/reactivity";
import { runSessionMachine } from "@/features/game/machines/run-session";
import { withActor } from "@/lib/__tests__/machine-harness";
import {
  makeGameCommandsFake,
  makeGameSettingsPeerFake,
  makeGameTelemetryFake,
  makeHighScorePeerFake,
  makeRunSessionPeerFake,
} from "@/features/game/machines/__tests__/peer-fakes";
import { INITIAL_RUN_SESSION } from "@/features/game/machines/run-session/constants";
import { INITIAL_WORD_CHALLENGE } from "@/features/game/machines/word-challenge/constants";

const makeTestMachine = () => {
  const commands = makeGameCommandsFake();
  const highScore = makeHighScorePeerFake();
  const runSession = makeRunSessionPeerFake();
  const settings = makeGameSettingsPeerFake({ solutionsLanguage: "En" });
  const telemetry = makeGameTelemetryFake({ sessionId: "test-session", solutionsLanguage: "En" });
  const layer = Layer.mergeAll(commands.layer, highScore.layer, runSession.layer, settings.layer, telemetry.layer);

  return {
    layer,
    commandCalls: commands.calls,
    highScoreEvents: highScore.events,
    runResult: runSession.runResult,
  };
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
    const { layer } = makeTestMachine();
    return withActor(
      runSessionMachine,
      ({ snapshot }) =>
        Effect.sync(() => {
          assert.isTrue(snapshot().matches({ active: "betweenWords" }));
        }),
      { input: activeRun, layer }
    );
  });

  it.effect("classifies a session without a run id as inactive", () => {
    const { layer } = makeTestMachine();
    return withActor(
      runSessionMachine,
      ({ snapshot }) =>
        Effect.sync(() => {
          assert.isTrue(snapshot().matches("inactive"));
        }),
      { input: INITIAL_RUN_SESSION(), layer }
    );
  });

  it.effect("starts a new run, clears any prior finished run, and requests the first word", () => {
    const { layer, commandCalls, runResult } = makeTestMachine();
    return withActor(
      runSessionMachine,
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
      { input: INITIAL_RUN_SESSION(), layer }
    );
  });

  it.effect("only accepts nextWordRequested between words", () => {
    const { layer, commandCalls } = makeTestMachine();
    return withActor(
      runSessionMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "nextWordRequested" });
          assert.isTrue(snapshot().matches({ active: "playing" }));

          yield* send({ type: "nextWordRequested" });
          assert.isTrue(snapshot().matches({ active: "playing" }));
          assert.deepEqual(commandCalls, ["requestNextWord"]);
        }),
      { input: activeRun, layer }
    );
  });

  it.effect("banks a won word and waits between words", () => {
    const { layer, commandCalls } = makeTestMachine();
    return withActor(
      runSessionMachine,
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
      { input: { ...activeRun, runScore: 100, streak: 2 }, layer }
    );
  });

  it.effect("ends the run on a lost word", () => {
    const { layer, commandCalls, highScoreEvents, runResult } = makeTestMachine();
    return withActor(
      runSessionMachine,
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
      { input: activeRun, layer }
    );
  });

  it.effect("forfeits the active run", () => {
    const { layer, commandCalls, highScoreEvents, runResult } = makeTestMachine();
    return withActor(
      runSessionMachine,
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
      { input: activeRun, layer }
    );
  });

  it.effect("abandons the active run when the solutions language changes", () => {
    const { layer } = makeTestMachine();
    return withActor(
      runSessionMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "nextWordRequested" });

          yield* send({ type: "solutionsLanguageChanged" });
          assert.isTrue(snapshot().matches("inactive"));
        }),
      { input: activeRun, layer }
    );
  });

  it.effect("charges a hack that completes between words", () => {
    const { layer } = makeTestMachine();
    return withActor(
      runSessionMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "runScoreSpent", amount: 120 });
          assert.strictEqual(snapshot().context.runScore, 380);

          yield* send({ type: "nextWordRequested" });
          yield* send({ type: "runScoreSpent", amount: 120 });
          assert.strictEqual(snapshot().context.runScore, 260);
        }),
      { input: { ...activeRun, runScore: 500 }, layer }
    );
  });

  it.effect("ignores a charge when no run is active", () => {
    const { layer } = makeTestMachine();
    return withActor(
      runSessionMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "runScoreSpent", amount: 120 });

          assert.isTrue(snapshot().matches("inactive"));
          assert.strictEqual(snapshot().context.runScore, 500);
        }),
      { input: { ...INITIAL_RUN_SESSION(), runScore: 500 }, layer }
    );
  });
});
