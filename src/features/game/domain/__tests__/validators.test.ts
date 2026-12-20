import { assert, describe, it } from "@effect/vitest";
import { HashSet } from "effect";
import { canSubmitGuess, classifyKey } from "../validators";

describe("validators", () => {
  describe("classifyKey", () => {
    it("classifies valid letters, normalizing them to uppercase", () => {
      assert.deepEqual(classifyKey("a"), { kind: "letter", letter: "A" });
      assert.deepEqual(classifyKey("Z"), { kind: "letter", letter: "Z" });
      assert.deepEqual(classifyKey("ą"), { kind: "letter", letter: "Ą" });
      assert.deepEqual(classifyKey("Ź"), { kind: "letter", letter: "Ź" });
    });

    it("classifies control keys", () => {
      assert.deepEqual(classifyKey("backspace"), { kind: "backspace" });
      assert.deepEqual(classifyKey("ENTER"), { kind: "enter" });
    });

    it("rejects invalid keys", () => {
      assert.deepEqual(classifyKey("1"), { kind: "invalid" });
      assert.deepEqual(classifyKey("!"), { kind: "invalid" });
      assert.deepEqual(classifyKey(" "), { kind: "invalid" });
      assert.deepEqual(classifyKey("Escape"), { kind: "invalid" });
    });
  });

  describe("canSubmitGuess", () => {
    const dictionary = HashSet.fromIterable(["APPLE", "BANAN", "CHERRY"]);
    const wordleGuesses: string[] = [];
    const currentTurn = 1;

    it("accepts valid 5-letter word in dictionary", () => {
      assert.isTrue(canSubmitGuess("APPLE", currentTurn, wordleGuesses, dictionary));
    });

    it("rejects words not in dictionary", () => {
      assert.isFalse(canSubmitGuess("BANAS", currentTurn, wordleGuesses, dictionary));
    });

    it("rejects words with incorrect length", () => {
      assert.isFalse(canSubmitGuess("APP", currentTurn, wordleGuesses, dictionary));
      assert.isFalse(canSubmitGuess("CHERRY", currentTurn, wordleGuesses, dictionary));
    });

    it("rejects duplicate guesses", () => {
      const guesses = ["APPLE"];
      assert.isFalse(canSubmitGuess("APPLE", 2, guesses, dictionary));
    });

    it("rejects guesses after turn limit", () => {
      assert.isFalse(canSubmitGuess("APPLE", 7, wordleGuesses, dictionary));
    });
  });
});
