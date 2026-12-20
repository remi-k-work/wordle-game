// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { GameContent } from "@/features/game/services/game-content";

// The real `make`, built through `layer` exactly as production does
describe("GameContent.layer", () => {
  it.effect("serves the decoded assets for each language", () =>
    Effect.gen(function* () {
      const content = yield* GameContent;

      assert.include(content.solutions("En"), "ABACK");
      assert.include(content.solutions("Pl"), "ABAJA");
      assert.isAbove(HashSet.size(content.dictionary("En")), 10000);
      assert.isTrue(HashSet.has(content.dictionary("En"), "ABACK"));
      assert.deepStrictEqual(content.keypad("En"), "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""));
      assert.isTrue(Option.isSome(content.definition("ABACK", "En")));
      assert.deepStrictEqual(content.definition("ABACK", "Pl"), Option.none());
    }).pipe(Effect.provide(GameContent.layer))
  );
});
