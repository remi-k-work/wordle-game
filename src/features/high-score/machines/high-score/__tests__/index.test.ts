import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { TestClock } from "effect/testing";
import { highScoreMachine } from "@/features/high-score/machines/high-score";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { withActor } from "@/lib/__tests__/machine-harness";
import { makeModalPeerFake, makeToastFake } from "@/features/game/machines/__tests__/peer-fakes";
import type { HighScoreEntry } from "@/features/high-score/domain/models";

const makeTestMachine = () => {
  const modal = makeModalPeerFake();
  const toast = makeToastFake();
  return { modal, toasts: toast.toasts, layer: Layer.mergeAll(modal.layer, toast.layer) };
};

const makeClientLayer = (top10: Effect.Effect<ReadonlyArray<HighScoreEntry>>, addNew: Effect.Effect<Option.Option<number>>) =>
  layerFake(RpcHighScoreClient, {
    top10HighScores: () => top10,
    addNewHighScore: () => addNew,
  });

const runFinished = { type: "runFinished", runScore: 100, streak: 2, solutionsLanguage: "En" } as const;

describe("highScoreMachine", () => {
  it.effect("prompts for initials when the finished run qualifies", () => {
    const { layer } = makeTestMachine();
    return withActor(
      highScoreMachine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send(runFinished);
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }));

          assert.strictEqual(snapshot().context.runScore, 100);
        }),
      { layer: Layer.merge(layer, makeClientLayer(Effect.succeed([]), Effect.succeedNone)) }
    );
  });

  it.effect("records the score and shows the success toast when the submission takes a slot", () => {
    const { layer, toasts } = makeTestMachine();
    return withActor(
      highScoreMachine,
      ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* send(runFinished);
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }));

          yield* send({ type: "initialsSubmitted", playerName: "ABC" });
          yield* waitFor((current) => current.matches("success"));

          assert.deepEqual(toasts, [{ title: "Score Recorded", description: "Good luck on your next run!" }]);
        }),
      { layer: Layer.merge(layer, makeClientLayer(Effect.succeed([]), Effect.succeedSome(7))) }
    );
  });

  it.effect("returns to awaiting and shows the error toast when the submission finds the board full", () => {
    const { layer, toasts } = makeTestMachine();
    return withActor(
      highScoreMachine,
      ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* send(runFinished);
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }));

          yield* send({ type: "initialsSubmitted", playerName: "ABC" });
          yield* waitFor((current) => current.matches("awaitingFinishedRun") && toasts.length > 0);

          assert.deepEqual(toasts, [{ type: "error", title: "Leaderboard Updated", description: "This score no longer qualifies for the Top 10." }]);
        }),
      { layer: Layer.merge(layer, makeClientLayer(Effect.succeed([]), Effect.succeedNone)) }
    );
  });

  it.effect("lets a newer finished run take over whatever the machine was doing", () => {
    const { layer } = makeTestMachine();
    return withActor(
      highScoreMachine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send(runFinished);
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }));

          yield* send({ type: "runFinished", runScore: 999, streak: 5, solutionsLanguage: "Pl" });
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }) && current.context.runScore === 999);

          assert.containsSubset(snapshot().context, { runScore: 999, streak: 5, solutionsLanguage: "Pl" });
        }),
      { layer: Layer.merge(layer, makeClientLayer(Effect.succeed([]), Effect.succeedNone)) }
    );
  });

  it.effect("shows the high-score modal after the success delay", () => {
    const { layer, modal } = makeTestMachine();
    return withActor(
      highScoreMachine,
      ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* send(runFinished);
          yield* waitFor((current) => current.matches({ form: "enteringInitials" }));

          yield* send({ type: "initialsSubmitted", playerName: "ABC" });
          yield* waitFor((current) => current.matches("success"));

          yield* TestClock.adjust(3000);
          yield* waitFor((current) => current.matches("awaitingFinishedRun") && modal.events.length > 0);

          assert.deepEqual(modal.events, [{ type: "opened", modalType: "high-score" }]);
        }),
      { layer: Layer.merge(layer, makeClientLayer(Effect.succeed([]), Effect.succeedSome(7))) }
    );
  });
});
