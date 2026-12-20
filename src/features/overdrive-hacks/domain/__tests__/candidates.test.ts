import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { computeEmpCandidates } from "../emp";
import { calculateSonarTarget, computeSonarCandidates } from "../sonar";

describe("overdrive hack candidates", () => {
  it("never offers the EMP a secret, guessed, or already-nuked letter", () => {
    const candidates = computeEmpCandidates("APPLE", ["BZZZZ"], ["A", "B", "C", "D", "E", "L", "P"], ["C"]);

    assert.deepEqual(candidates, ["D"]);
  });

  it("only offers Sonar vowels the player has not already found or revealed", () => {
    const candidates = computeSonarCandidates("AUDIO", ["ALERT"], ["A", "E", "I", "O", "U"], ["U"]);

    // A was genuinely found in ALERT; U was already revealed by Sonar.
    assert.deepEqual(candidates, ["I", "O"]);
  });

  it.effect("reveals every position of the selected vowel", () =>
    Effect.gen(function* () {
      const target = yield* calculateSonarTarget("SPEED", [], ["E"], []);

      assert.deepEqual(target, Option.some({ vowel: "E", positions: [2, 3] }));
    })
  );
});
