// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { GameContent } from "@/features/game/services/game-content";

// The real `make`, built through `layer` exactly as production does
describe("GameContent.layer", () => {
  it.effect("serves the decoded assets for each language", () =>
    Effect.gen(function* () {
      const content = yield* GameContent;

      expect(content.solutions("En")).toContain("ABACK");
      expect(content.solutions("Pl")).toContain("ABAJA");
      expect(HashSet.size(content.dictionary("En"))).toBeGreaterThan(10000);
      expect(HashSet.has(content.dictionary("En"), "ABACK")).toBe(true);
      expect(content.keypad("En")).toStrictEqual("ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""));
      expect(Option.isSome(content.definition("ABACK", "En"))).toBe(true);
      expect(content.definition("ABACK", "Pl")).toStrictEqual(Option.none());
    }).pipe(Effect.provide(GameContent.layer))
  );
});
