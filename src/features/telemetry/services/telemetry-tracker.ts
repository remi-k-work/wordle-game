// services, features, and other libraries
import { Context, DateTime, Duration, Effect, Layer, Metric, Number, Option } from "effect";
import { metrics } from "@/features/telemetry/domain/metrics";

// types
import type { RunDeathReason, SolutionsLanguage } from "@/features/game/domain/models";
import type { WordChallenge } from "@/features/game/machines/word-challenge/models";
import type { RunSession } from "@/features/game/machines/run-session/models";

// What the tracker needs from application state, read by the caller at tracking time so the service itself never touches the atoms
export type TelemetryAttributes = {
  readonly sessionId: string;
  readonly solutionsLanguage: SolutionsLanguage;
};

// constants
import { SPAN_LOG_RUN_COMPLETED, SPAN_LOG_WORD_WON } from "@/features/telemetry/domain/constants";

// The turn the player actually guessed on (the machine increments `currentTurn` on submit)
const guessedTurnOf = (wordChallenge: WordChallenge) => wordChallenge.currentTurn - 1;

// Record one update against a metric, tagged with the caller's current session attributes
const trackMetric = <Input>(attributes: TelemetryAttributes, metric: Metric.Metric<Input, unknown>, input: Input) =>
  Metric.update(metric.pipe(Metric.withAttributes(attributes)), input);

// Run `f` with the present value and do nothing when the option is absent, keeping the "skip if absent" policy in one place
const whenSome = <A>(option: Option.Option<A>, f: (value: A) => Effect.Effect<void>): Effect.Effect<void> =>
  Option.match(option, { onNone: () => Effect.void, onSome: f });

// Log the exact details of a won word when its run id, secret word and score are all present
const logWordWon = Effect.fn(SPAN_LOG_WORD_WON)(function* (attributes: TelemetryAttributes, runSession: RunSession, wordChallenge: WordChallenge) {
  const { solutionsLanguage } = attributes;
  const guessedTurn = guessedTurnOf(wordChallenge);

  yield* whenSome(
    Option.all({ runId: runSession.runId, theSecretWord: wordChallenge.theSecretWord, wordScore: wordChallenge.wordScore }),
    ({ runId, theSecretWord, wordScore }) =>
      Effect.annotateCurrentSpan({ runId, solutionsLanguage, theSecretWord, guessedTurn, timeSeconds: wordScore.timeSeconds })
  );
});

// Log the exact details of a completed run when its run id is present, with a missing secret word degraded to "N/A"
const logRunCompleted = Effect.fn(SPAN_LOG_RUN_COMPLETED)(function* (
  attributes: TelemetryAttributes,
  runSession: RunSession,
  wordChallenge: WordChallenge,
  deathReason: RunDeathReason
) {
  const { sessionId, solutionsLanguage } = attributes;
  const finalScore = runSession.runScore;
  const finalStreak = runSession.streak;

  // Clamp elapsed time at 0 so a persisted `createdAt` ahead of the clock cannot produce a negative duration
  const now = yield* DateTime.now;
  const createdAt = Option.getOrElse(runSession.createdAt, () => now);
  const durationSeconds = Number.clamp({ minimum: 0, maximum: Infinity })(DateTime.distance(createdAt, now).pipe(Duration.toSeconds, Math.floor));

  yield* whenSome(runSession.runId, (runId) =>
    Effect.annotateCurrentSpan({
      runId,
      sessionId,
      solutionsLanguage,
      deathReason,
      // The secret word is only meaningful for "Guesses" deaths; every other death reason (and a puzzle that never had one) degrades to "N/A"
      failedOnWord: deathReason === "Guesses" ? Option.getOrElse(wordChallenge.theSecretWord, () => "N/A") : "N/A",
      finalScore,
      finalStreak,
      durationSeconds,
    })
  );
});

// Track metrics related to submitting an invalid guess (stream 2 -> global_pulse)
const trackInvalidGuessSubmitted = Effect.fnUntraced(function* (attributes: TelemetryAttributes) {
  yield* trackMetric(attributes, metrics.invalidGuesses, 1);
});

// Track metrics related to submitting a valid guess (stream 2 -> global_pulse)
const trackValidGuessSubmitted = Effect.fnUntraced(function* (attributes: TelemetryAttributes, wordChallenge: WordChallenge) {
  const currentGuessWord = wordChallenge.currentGuessWord;
  const currentTurn = wordChallenge.currentTurn;

  yield* trackMetric(attributes, metrics.validGuesses, 1);

  // Track the opening guess for the very first valid submission of the game
  if (currentTurn === 1) yield* trackMetric(attributes, metrics.openingGuesses, currentGuessWord);
});

// Track metrics related to the action of starting a new run (stream 2 -> global_pulse)
const trackStartedNewRun = Effect.fnUntraced(function* (attributes: TelemetryAttributes) {
  yield* trackMetric(attributes, metrics.runsStarted, 1);
});

// Track metrics related to the action of forfeiting a run (stream 2 -> global_pulse)
const trackForfeitedRun = Effect.fnUntraced(function* (attributes: TelemetryAttributes, runSession: RunSession, wordChallenge: WordChallenge) {
  const runId = runSession.runId;
  const streak = runSession.streak;

  // If the run has not started yet, there is nothing to track
  if (Option.isNone(runId)) return;

  yield* trackMetric(attributes, metrics.arcadeRunLength, streak);
  yield* trackMetric(attributes, metrics.runDeathReason, "Forfeit");

  yield* logRunCompleted(attributes, runSession, wordChallenge, "Forfeit");
});

// Track metrics related to the event of winning the game (stream 2 -> global_pulse)
const trackWordWon = Effect.fnUntraced(function* (attributes: TelemetryAttributes, runSession: RunSession, wordChallenge: WordChallenge) {
  const guessedTurn = guessedTurnOf(wordChallenge);

  yield* trackMetric(attributes, metrics.guessesToWin, guessedTurn);

  // `timeToSolve` needs the volatile word score, which may be absent; skip it gracefully instead of failing
  yield* whenSome(wordChallenge.wordScore, (wordScore) => trackMetric(attributes, metrics.timeToSolve, wordScore.timeSeconds));

  yield* trackMetric(attributes, metrics.gamesPlayed, 1);
  if (guessedTurn === 1) yield* trackMetric(attributes, metrics.perfectGames, 1);

  yield* logWordWon(attributes, runSession, wordChallenge);
});

// Track metrics related to the event of losing the game (stream 2 -> global_pulse)
const trackWordLost = Effect.fnUntraced(function* (attributes: TelemetryAttributes, runSession: RunSession, wordChallenge: WordChallenge) {
  const streak = runSession.streak;

  // Same policy as trackForfeitedRun: a loss without a started run has nothing to track
  if (Option.isNone(runSession.runId)) return;

  yield* trackMetric(attributes, metrics.gamesPlayed, 1);
  yield* trackMetric(attributes, metrics.arcadeRunLength, streak);

  // `failedWords` needs the secret word; skip it if the puzzle never had one
  yield* whenSome(wordChallenge.theSecretWord, (theSecretWord) => trackMetric(attributes, metrics.failedWords, theSecretWord));

  yield* trackMetric(attributes, metrics.runDeathReason, "Guesses");

  yield* logRunCompleted(attributes, runSession, wordChallenge, "Guesses");
});

// Single surface for every telemetry event; the caller passes the current session attributes, so the layer has no state dependency and stays pure
export class TelemetryTracker extends Context.Service<TelemetryTracker>()("TelemetryTracker", {
  make: Effect.succeed({
    trackStartedNewRun,
    trackForfeitedRun,
    trackValidGuessSubmitted,
    trackInvalidGuessSubmitted,
    trackWordWon,
    trackWordLost,
  } as const),
}) {
  // Production: `make` as-is — its construction has no dependencies to provide
  static readonly layer = Layer.effect(this, this.make);

  // Test-only: every method is a no-op, so tests provide the tracker without recording metrics or emitting spans
  static readonly layerTest = Layer.succeed(
    TelemetryTracker,
    TelemetryTracker.of({
      trackStartedNewRun: () => Effect.void,
      trackForfeitedRun: () => Effect.void,
      trackValidGuessSubmitted: () => Effect.void,
      trackInvalidGuessSubmitted: () => Effect.void,
      trackWordWon: () => Effect.void,
      trackWordLost: () => Effect.void,
    })
  );
}
