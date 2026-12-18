// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { createEffectActor, waitFor } from "@xstate/effect";
import { sendAndAwait } from "@xstate/effect/test";
import { makeHighScoreMachine } from "@/features/high-score/machines/high-score";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { freshMetricRegistry } from "@/features/telemetry/services/__tests__/fresh-metric-registry";

// types
import type { HighScoreEntry } from "@/features/high-score/domain/models";
import type { HighScoreToast } from "@/features/high-score/machines/high-score";

// The qualification and submission actors do real RPC work; injecting a content
// fake client keeps the machine -> actor -> RPC call path without a network. The
// toast sink is injected too, so the outcome actions run for real and the test
// observes the copy they show
const toasts: HighScoreToast[] = [];

const machine = makeHighScoreMachine({
  modalSend: Atom.writable(
    () => undefined,
    () => {}
  ),
  showToast: (toast) => void toasts.push(toast),
});

// The actions are a typed `ActionImplementations` record, so the machine's
// requirements include the AtomRegistry and TelemetryTracker even though the
// asserted success/qualification actions use neither; a throwaway registry, the
// real tracker, and a fresh metric registry satisfy the type and keep each test
// isolated
const makeClientLayer = (top10: Effect.Effect<ReadonlyArray<HighScoreEntry>>, addNew: Effect.Effect<Option.Option<number>>) =>
  Layer.mergeAll(
    layerFake(RpcHighScoreClient, {
      top10HighScores: () => top10,
      addNewHighScore: () => addNew,
    }),
    TelemetryTracker.layer,
    freshMetricRegistry,
    Layer.succeed(AtomRegistry.AtomRegistry, AtomRegistry.make())
  );

const runFinished = { type: "runFinished", runScore: 100, streak: 2, solutionsLanguage: "En" } as const;

describe("highScoreMachine", () => {
  it.effect("prompts for initials when the finished run qualifies", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(machine);
      yield* sendAndAwait(actor, runFinished);
      yield* waitFor(actor, (current) => current.matches({ form: "enteringInitials" }));

      expect(actor.getSnapshot().context.runScore).toBe(100);
    }).pipe(Effect.scoped, Effect.provide(makeClientLayer(Effect.succeed([]), Effect.succeedNone)))
  );

  it.effect("records the score and shows the success toast when the submission takes a slot", () =>
    Effect.gen(function* () {
      toasts.length = 0;
      const actor = yield* createEffectActor(machine);
      yield* sendAndAwait(actor, runFinished);
      yield* waitFor(actor, (current) => current.matches({ form: "enteringInitials" }));

      yield* sendAndAwait(actor, { type: "initialsSubmitted", playerName: "ABC" });
      yield* waitFor(actor, (current) => current.matches("success"));

      expect(toasts).toEqual([{ title: "Score Recorded", description: "Good luck on your next run!" }]);
    }).pipe(Effect.scoped, Effect.provide(makeClientLayer(Effect.succeed([]), Effect.succeedSome(7))))
  );

  it.effect("returns to awaiting and shows the error toast when the submission finds the board full", () =>
    Effect.gen(function* () {
      toasts.length = 0;
      const actor = yield* createEffectActor(machine);
      yield* sendAndAwait(actor, runFinished);
      yield* waitFor(actor, (current) => current.matches({ form: "enteringInitials" }));

      yield* sendAndAwait(actor, { type: "initialsSubmitted", playerName: "ABC" });
      yield* waitFor(actor, (current) => current.matches("awaitingFinishedRun") && toasts.length > 0);

      expect(toasts).toEqual([{ type: "error", title: "Leaderboard Updated", description: "This score no longer qualifies for the Top 10." }]);
    }).pipe(Effect.scoped, Effect.provide(makeClientLayer(Effect.succeed([]), Effect.succeedNone)))
  );

  it.effect("lets a newer finished run take over whatever the machine was doing", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(machine);
      yield* sendAndAwait(actor, runFinished);
      yield* waitFor(actor, (current) => current.matches({ form: "enteringInitials" }));

      yield* sendAndAwait(actor, { type: "runFinished", runScore: 999, streak: 5, solutionsLanguage: "Pl" });
      yield* waitFor(actor, (current) => current.matches({ form: "enteringInitials" }) && current.context.runScore === 999);

      expect(actor.getSnapshot().context).toMatchObject({ runScore: 999, streak: 5, solutionsLanguage: "Pl" });
    }).pipe(Effect.scoped, Effect.provide(makeClientLayer(Effect.succeed([]), Effect.succeedNone)))
  );
});
