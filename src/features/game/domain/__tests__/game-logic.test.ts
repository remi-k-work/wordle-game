import { assert, describe, it } from "@effect/vitest";
import { Effect, DateTime, Duration, HashMap, HashSet, Option } from "effect";
import { TestClock } from "effect/testing";
import {
  calculateScore,
  computeGreyLetters,
  computeKeypadState,
  calculatePotentialScore,
  calculatePotentialScoreFromElapsed,
} from "@/features/game/domain/game-logic";
import { formatDuration } from "@/domain/formatters";

describe("gameLogic", () => {
  describe("calculateScore", () => {
    it.effect("calculates base points correctly for different turns", () =>
      Effect.gen(function* () {
        const start = Option.some(yield* DateTime.now);
        yield* TestClock.adjust(Duration.seconds(45));
        const end = yield* DateTime.now;

        const scoreTurn1 = calculateScore(1, start, end);
        const scoreTurn6 = calculateScore(6, start, end);

        assert.strictEqual(scoreTurn1.basePointsPerTurn, 1000);
        assert.strictEqual(scoreTurn6.basePointsPerTurn, 100);
      })
    );

    it.effect("applies speed multipliers correctly", () =>
      Effect.gen(function* () {
        const start = Option.some(yield* DateTime.now);

        // < 30s: 1.5x
        yield* TestClock.adjust(Duration.seconds(20));
        const scoreFast = calculateScore(4, start, yield* DateTime.now);
        assert.strictEqual(scoreFast.speedMultiplier, 1.5);
        assert.strictEqual(scoreFast.wordScore, 600); // 400 * 1.5

        // < 60s: 1.2x
        // We are already at 20s, add 25s more to reach 45s
        yield* TestClock.adjust(Duration.seconds(25));
        const scoreMedium = calculateScore(4, start, yield* DateTime.now);
        assert.strictEqual(scoreMedium.speedMultiplier, 1.2);
        assert.strictEqual(scoreMedium.wordScore, 480); // 400 * 1.2

        // < 180s: 1.0x
        // We are at 45s, add 75s more to reach 120s
        yield* TestClock.adjust(Duration.seconds(75));
        const scoreSlow = calculateScore(4, start, yield* DateTime.now);
        assert.strictEqual(scoreSlow.speedMultiplier, 1.0);
        assert.strictEqual(scoreSlow.wordScore, 400); // 400 * 1.0

        // >= 180s: 0.8x
        // We are at 120s, add 80s more to reach 200s
        yield* TestClock.adjust(Duration.seconds(80));
        const scoreVerySlow = calculateScore(4, start, yield* DateTime.now);
        assert.strictEqual(scoreVerySlow.speedMultiplier, 0.8);
        assert.strictEqual(scoreVerySlow.wordScore, 320); // 400 * 0.8
      })
    );
  });

  describe("calculatePotentialScore", () => {
    it.effect("calculates potential score correctly based on turn and speed", () =>
      Effect.gen(function* () {
        const start = yield* DateTime.now;

        // Turn 1 (first guess), no time elapsed -> Full base points (1000) * max multiplier (1.5) = 1500
        assert.strictEqual(calculatePotentialScore(1, Option.none(), start), 1500);

        // Turn 1, 20s elapsed -> 1000 * 1.5 = 1500
        yield* TestClock.adjust(Duration.seconds(20));
        assert.strictEqual(calculatePotentialScore(1, Option.some(start), yield* DateTime.now), 1500);

        // Turn 3 (two guesses completed), 45s elapsed -> 600 * 1.2 = 720
        // We are at 20s, add 25s more to reach 45s
        yield* TestClock.adjust(Duration.seconds(25));
        assert.strictEqual(calculatePotentialScore(3, Option.some(start), yield* DateTime.now), 720);
      })
    );
  });

  describe("calculatePotentialScoreFromElapsed", () => {
    it("applies the base points and speed multiplier for the elapsed duration", () => {
      // Turn 1 (1000 base): < 30s -> 1.5x = 1500
      assert.strictEqual(calculatePotentialScoreFromElapsed(1, 20), 1500);
      // Turn 4 (400 base): < 30s -> 1.5x = 600
      assert.strictEqual(calculatePotentialScoreFromElapsed(4, 20), 600);
      // Turn 4 (400 base): < 60s -> 1.2x = 480
      assert.strictEqual(calculatePotentialScoreFromElapsed(4, 45), 480);
      // Turn 4 (400 base): < 180s -> 1.0x = 400
      assert.strictEqual(calculatePotentialScoreFromElapsed(4, 120), 400);
      // Turn 4 (400 base): >= 180s -> 0.8x = 320
      assert.strictEqual(calculatePotentialScoreFromElapsed(4, 200), 320);
    });

    it.effect("agrees with the start-time-resolved projection for the same elapsed duration", () =>
      Effect.gen(function* () {
        const start = yield* DateTime.now;
        yield* TestClock.adjust(Duration.seconds(45));
        const now = yield* DateTime.now;

        // Both entry points resolve the same duration to the same score (turn 3, 45s -> 600 * 1.2 = 720)
        assert.strictEqual(calculatePotentialScoreFromElapsed(3, 45), 720);
        assert.strictEqual(calculatePotentialScore(3, Option.some(start), now), 720);
      })
    );
  });

  describe("computeKeypadState", () => {
    it("accumulates colors correctly", () => {
      const keypad = computeKeypadState("APPLE", ["AMPLE", "PAPER"]);
      // AMPLE -> A:green, M:grey, P:green, L:green, E:green
      // PAPER -> P:green, A:yellow, P:green, E:green, R:grey
      // Assert the Option itself instead of unwrapping through null: a missing
      // key fails as a readable Option mismatch instead of a null comparison
      assert.deepEqual(HashMap.get(keypad, "A"), Option.some("green")); // yellow in PAPER, but green in AMPLE
      assert.deepEqual(HashMap.get(keypad, "M"), Option.some("grey"));
      assert.deepEqual(HashMap.get(keypad, "P"), Option.some("green"));
      assert.deepEqual(HashMap.get(keypad, "R"), Option.some("grey"));
    });
  });

  describe("computeGreyLetters", () => {
    it("collects letters absent from the secret word across all guesses", () => {
      const greyLetters = computeGreyLetters("APPLE", ["AMPLE", "PAPER"]);
      // AMPLE greys M; PAPER greys R — A, P, L, E exist in the secret and stay live
      assert.isTrue(HashSet.has(greyLetters, "M"));
      assert.isTrue(HashSet.has(greyLetters, "R"));
      assert.isFalse(HashSet.has(greyLetters, "A"));
      assert.isFalse(HashSet.has(greyLetters, "P"));
      assert.isFalse(HashSet.has(greyLetters, "L"));
      assert.isFalse(HashSet.has(greyLetters, "E"));
    });

    it("never greys a letter that exists in the secret word, no matter the guesses", () => {
      const greyLetters = computeGreyLetters("APPLE", ["MELON", "ROLES", "TOMBS"]);
      // M, N, O, R, S, T, B are absent from APPLE; every A/P/L/E occurrence is yellow/green
      assert.isTrue(HashSet.has(greyLetters, "N"));
      assert.isTrue(HashSet.has(greyLetters, "T"));
      assert.isFalse(HashSet.has(greyLetters, "A"));
      assert.isFalse(HashSet.has(greyLetters, "P"));
      assert.isFalse(HashSet.has(greyLetters, "L"));
      assert.isFalse(HashSet.has(greyLetters, "E"));
    });

    it("returns an empty set when no guesses exist yet", () => {
      const greyLetters = computeGreyLetters("APPLE", []);
      assert.strictEqual(HashSet.size(greyLetters), 0);
    });
  });

  describe("formatTime", () => {
    it.effect("formats time in mm:ss for durations under an hour", () =>
      Effect.gen(function* () {
        const start = yield* DateTime.now;
        yield* TestClock.adjust(Duration.sum(Duration.minutes(2), Duration.seconds(45)));
        const end = yield* DateTime.now;

        assert.strictEqual(formatDuration(DateTime.distance(start, end)), "02:45");
      })
    );

    it.effect("formats time in HH:mm:ss for durations over an hour", () =>
      Effect.gen(function* () {
        const start = yield* DateTime.now;
        const oneHourFiveMinsTenSecs = Duration.sum(Duration.hours(1), Duration.sum(Duration.minutes(5), Duration.seconds(10)));
        yield* TestClock.adjust(oneHourFiveMinsTenSecs);
        const end = yield* DateTime.now;

        assert.strictEqual(formatDuration(DateTime.distance(start, end)), "01:05:10");
      })
    );

    it.effect("pads single digits with zeros", () =>
      Effect.gen(function* () {
        const start = yield* DateTime.now;
        yield* TestClock.adjust(Duration.seconds(5));
        const end = yield* DateTime.now;

        assert.strictEqual(formatDuration(DateTime.distance(start, end)), "00:05");
      })
    );

    it.effect("formats time with days for durations over 24 hours", () =>
      Effect.gen(function* () {
        const start = yield* DateTime.now;

        const duration = Duration.sum(Duration.days(1), Duration.sum(Duration.hours(2), Duration.sum(Duration.minutes(3), Duration.seconds(4))));

        yield* TestClock.adjust(duration);
        const end = yield* DateTime.now;

        assert.strictEqual(formatDuration(DateTime.distance(start, end)), "1d 02:03:04");
      })
    );
  });
});
