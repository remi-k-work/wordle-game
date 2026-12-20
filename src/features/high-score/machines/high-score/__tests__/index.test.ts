// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { makeHighScoreMachine } from "@/features/high-score/machines/high-score";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { makeEventSink, withActor } from "@/lib/__tests__/machine-harness";

// types
import type { EventFromLogic } from "xstate";
import type { HighScoreEntry } from "@/features/high-score/domain/models";
import type { HighScoreToast } from "@/features/high-score/machines/high-score";
import type { modalMachine } from "@/machines/modal";

// The qualification and submission actors do real RPC work; injecting a content
// fake client keeps the machine -> actor -> RPC call path without a network. The
// toast sink is injected too, so the outcome actions run for real and the test
// observes the copy they show
const makeTestMachine = () => {
  const toasts: HighScoreToast[] = [];
  const modalSink = makeEventSink<EventFromLogic<typeof modalMachine>>();
  const machine = makeHighScoreMachine({
    modalSend: modalSink.atom,
    showToast: (toast) => void toasts.push(toast),
  });

  return { machine, toasts };
};

const makeClientLayer = (top10: Effect.Effect<ReadonlyArray<HighScoreEntry>>, addNew: Effect.Effect<Option.Option<number>>) =>
  layerFake(RpcHighScoreClient, {
    top10HighScores: () => top10,
    addNewHighScore: () => addNew,
  });

const runFinished = { type: "runFinished", runScore: 100, streak: 2, solutionsLanguage: "En" } as const;

describe("highScoreMachine", () => {
  it.effect("prompts for initials when the finished run qualifies", () => {
    const { machine } = makeTestMachine();
    return withActor(
      machine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send(runFinished);
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }));

          assert.strictEqual(snapshot().context.runScore, 100);
        }),
      { layer: makeClientLayer(Effect.succeed([]), Effect.succeedNone) }
    );
  });

  it.effect("records the score and shows the success toast when the submission takes a slot", () => {
    const { machine, toasts } = makeTestMachine();
    return withActor(
      machine,
      ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* send(runFinished);
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }));

          yield* send({ type: "initialsSubmitted", playerName: "ABC" });
          yield* waitFor((current) => current.matches("success"));

          assert.deepEqual(toasts, [{ title: "Score Recorded", description: "Good luck on your next run!" }]);
        }),
      { layer: makeClientLayer(Effect.succeed([]), Effect.succeedSome(7)) }
    );
  });

  it.effect("returns to awaiting and shows the error toast when the submission finds the board full", () => {
    const { machine, toasts } = makeTestMachine();
    return withActor(
      machine,
      ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* send(runFinished);
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }));

          yield* send({ type: "initialsSubmitted", playerName: "ABC" });
          yield* waitFor((current) => current.matches("awaitingFinishedRun") && toasts.length > 0);

          assert.deepEqual(toasts, [{ type: "error", title: "Leaderboard Updated", description: "This score no longer qualifies for the Top 10." }]);
        }),
      { layer: makeClientLayer(Effect.succeed([]), Effect.succeedNone) }
    );
  });

  it.effect("lets a newer finished run take over whatever the machine was doing", () => {
    const { machine } = makeTestMachine();
    return withActor(
      machine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send(runFinished);
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }));

          yield* send({ type: "runFinished", runScore: 999, streak: 5, solutionsLanguage: "Pl" });
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }) && current.context.runScore === 999);

          assert.containsSubset(snapshot().context, { runScore: 999, streak: 5, solutionsLanguage: "Pl" });
        }),
      { layer: makeClientLayer(Effect.succeed([]), Effect.succeedNone) }
    );
  });
});
