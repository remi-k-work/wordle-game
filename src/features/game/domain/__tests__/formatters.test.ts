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
      assert.strictEqual(result[0].color, "green");
      assert.strictEqual(result[1].color, "grey");
      assert.strictEqual(result[2].color, "green");
      assert.strictEqual(result[3].color, "green");
      assert.strictEqual(result[4].color, "green");
    });

    it("marks yellow for correct letters in wrong positions", () => {
      const result = formatGuess("APPLE", "PEACH");
      assert.strictEqual(result[0].color, "yellow");
      assert.strictEqual(result[1].color, "yellow");
      assert.strictEqual(result[2].color, "yellow");
      assert.strictEqual(result[3].color, "grey");
      assert.strictEqual(result[4].color, "grey");
    });

    it("handles duplicate letters correctly (Wordle rules)", () => {
      const result1 = formatGuess("APPLE", "AALAS");
      assert.strictEqual(result1[0].color, "green");
      assert.strictEqual(result1[1].color, "grey");

      const result2 = formatGuess("ABBEY", "BABES");
      assert.strictEqual(result2[0].color, "yellow");
      assert.strictEqual(result2[1].color, "yellow");
      assert.strictEqual(result2[2].color, "green");
      assert.strictEqual(result2[3].color, "green");
      assert.strictEqual(result2[4].color, "grey");
    });

    it("prioritizes green over yellow for duplicates: ABBEY vs BABES", () => {
      const result = formatGuess("ABBEY", "BABES");
      assert.strictEqual(result[0].color, "yellow");
      assert.strictEqual(result[1].color, "yellow");
      assert.strictEqual(result[2].color, "green");
      assert.strictEqual(result[3].color, "green");
      assert.strictEqual(result[4].color, "grey");
    });

    it("handles complex duplicate case: ABBEY vs KEBAB", () => {
      const result = formatGuess("ABBEY", "KEBAB");
      assert.strictEqual(result[0].color, "grey");
      assert.strictEqual(result[1].color, "yellow");
      assert.strictEqual(result[2].color, "green");
      assert.strictEqual(result[3].color, "yellow");
      assert.strictEqual(result[4].color, "yellow");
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
