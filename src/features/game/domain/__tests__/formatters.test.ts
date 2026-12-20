import { assert, describe, it } from "@effect/vitest";
import { formatGuess, speedMultiplierToCategoryEmoji } from "../formatters";

describe("formatters", () => {
  describe("formatGuess", () => {
    it("marks all grey if no letters match", () => {
      const result = formatGuess("APPLE", "BIRDS");
      assert.isTrue(result.every((t) => t.color === "grey"));
    });

    it("marks green for correct positions", () => {
      const result = formatGuess("APPLE", "AMPLE");
      assert.strictEqual(result[0].color, "green"); // A
      assert.strictEqual(result[1].color, "grey"); // M
      assert.strictEqual(result[2].color, "green"); // P
      assert.strictEqual(result[3].color, "green"); // L
      assert.strictEqual(result[4].color, "green"); // E
    });

    it("marks yellow for correct letters in wrong positions", () => {
      const result = formatGuess("APPLE", "PEACH");
      assert.strictEqual(result[0].color, "yellow"); // P
      assert.strictEqual(result[1].color, "yellow"); // E
      assert.strictEqual(result[2].color, "yellow"); // A
      assert.strictEqual(result[3].color, "grey"); // C
      assert.strictEqual(result[4].color, "grey"); // H
    });

    it("handles duplicate letters correctly (Wordle rules)", () => {
      // Secret has one 'A', guess has two. First should be yellow, second grey.
      const result1 = formatGuess("APPLE", "AALAS");
      assert.strictEqual(result1[0].color, "green"); // A (correct)
      assert.strictEqual(result1[1].color, "grey"); // A (duplicate, not in word anymore)

      // Secret has two 'B's, guess has three.
      const result2 = formatGuess("ABBEY", "BABES");
      assert.strictEqual(result2[0].color, "yellow"); // B (at index 0, exists at 1 or 2)
      assert.strictEqual(result2[1].color, "yellow"); // A (at index 1, exists at 0)
      assert.strictEqual(result2[2].color, "green"); // B (at index 2, correct)
      assert.strictEqual(result2[3].color, "green"); // E (at index 3, correct)
      assert.strictEqual(result2[4].color, "grey"); // S (at index 4, not in word)
    });

    it("prioritizes green over yellow for duplicates: ABBEY vs BABES", () => {
      const result = formatGuess("ABBEY", "BABES");
      // Secret: A B B E Y
      // Guess:  B A B E S
      // G:      . . B E .  (B at index 2, E at index 3 are green)
      // Y:      B A . . .  (B at index 0 is yellow (matches index 1), A at index 1 is yellow (matches index 0))
      assert.strictEqual(result[0].color, "yellow"); // B
      assert.strictEqual(result[1].color, "yellow"); // A
      assert.strictEqual(result[2].color, "green"); // B
      assert.strictEqual(result[3].color, "green"); // E
      assert.strictEqual(result[4].color, "grey"); // S
    });

    it("handles complex duplicate case: ABBEY vs KEBAB", () => {
      const result = formatGuess("ABBEY", "KEBAB");
      // Secret: A B B E Y
      // Guess:  K E B A B
      // G:      . . B . . (B at index 2 is green)
      // Y:      . E . A B (E matches 3, A matches 0, B matches 1)
      assert.strictEqual(result[0].color, "grey"); // K
      assert.strictEqual(result[1].color, "yellow"); // E
      assert.strictEqual(result[2].color, "green"); // B
      assert.strictEqual(result[3].color, "yellow"); // A
      assert.strictEqual(result[4].color, "yellow"); // B
    });
  });

  describe("speedMultiplierToCategoryEmoji", () => {
    it("returns the category emoji for known multipliers", () => {
      assert.strictEqual(speedMultiplierToCategoryEmoji(1.5), "🚀");
      assert.strictEqual(speedMultiplierToCategoryEmoji(1.2), "⚡");
      assert.strictEqual(speedMultiplierToCategoryEmoji(1), "⏱️");
      assert.strictEqual(speedMultiplierToCategoryEmoji(0.8), "🐌");
    });

    it("falls back for an unknown multiplier", () => {
      assert.strictEqual(speedMultiplierToCategoryEmoji(2), "?");
    });
  });
});
