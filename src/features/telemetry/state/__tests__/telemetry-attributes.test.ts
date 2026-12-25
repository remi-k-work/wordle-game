import { assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Layer, Metric, Option } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { GameTelemetry, makeGameTelemetryLayer } from "@/features/telemetry/state/telemetry-attributes";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { GameSettingsPeer } from "@/features/settings/machines/game-settings/service";
import { freshMetricRegistry } from "@/features/telemetry/services/__tests__/fresh-metric-registry";
import { metrics } from "@/features/telemetry/domain/metrics";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { WordChallenge } from "@/features/game/machines/word-challenge/models";

const SESSION_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const NEXT_SESSION_ID = "550e8400-e29b-41d4-a716-446655440000";

const wordChallenge: WordChallenge = {
  dictionary: Option.none(),
  theSecretWord: Option.some("APPLE"),
  currentGuessWord: "CRANE",
  wordleGuesses: [],
  currentTurn: 1,
  startTime: Option.none(),
  wordScore: Option.none(),
  greyLetters: HashSet.empty(),
  blockedLetters: HashSet.empty(),
};

const makeTestLayer = (sessionId: Atom.Atom<string>, solutionsLanguage: Atom.Atom<SolutionsLanguage>) =>
  makeGameTelemetryLayer(sessionId).pipe(
    Layer.provide(Layer.succeed(GameSettingsPeer, { solutionsLanguage })),
    Layer.provide(TelemetryTracker.layer),
    Layer.provideMerge(AtomRegistry.layer),
    Layer.provideMerge(freshMetricRegistry)
  );

describe("GameTelemetry", () => {
  it.effect("forwards tracker events with the attributes current at invocation time", () => {
    const sessionId = Atom.make(SESSION_ID);
    const solutionsLanguage = Atom.make<SolutionsLanguage>("En");

    return Effect.gen(function* () {
      const telemetry = yield* GameTelemetry;

      yield* telemetry.trackStartedNewRun;
      yield* telemetry.trackValidGuessSubmitted(wordChallenge);

      const snapshots = yield* Metric.snapshot;
      const enStarted = snapshots.find((snapshot) => snapshot.id === metrics.runsStarted.id);
      assert.deepStrictEqual(enStarted?.attributes, { sessionId: SESSION_ID, solutionsLanguage: "En" });
      assert.strictEqual(enStarted?.type === "Counter" ? enStarted.state.count : undefined, 1);

      const openingGuesses = snapshots.find((snapshot) => snapshot.id === metrics.openingGuesses.id);
      assert.strictEqual(openingGuesses?.type === "Frequency" ? openingGuesses.state.occurrences.get("CRANE") : undefined, 1);

      yield* Atom.set(sessionId, NEXT_SESSION_ID);
      yield* Atom.set(solutionsLanguage, "Pl");
      yield* telemetry.trackStartedNewRun;

      const updated = (yield* Metric.snapshot).find((snapshot) => snapshot.id === metrics.runsStarted.id && snapshot.attributes?.sessionId === NEXT_SESSION_ID);
      assert.deepStrictEqual(updated?.attributes, { sessionId: NEXT_SESSION_ID, solutionsLanguage: "Pl" });
      assert.strictEqual(updated?.type === "Counter" ? updated.state.count : undefined, 1);
    }).pipe(Effect.provide(makeTestLayer(sessionId, solutionsLanguage)));
  });
});
