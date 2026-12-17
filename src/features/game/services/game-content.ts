// services, features, and other libraries
import { Context, Effect, HashSet, Layer, Option, Record, Schema } from "effect";
import { Keypad, TheSecretWord } from "@/features/game/domain/models";
import { matchLanguage } from "@/features/game/domain/helpers";

// assets
import solutionsEnJson from "@/assets/data/solutions-en.json";
import solutionsPlJson from "@/assets/data/solutions-pl.json";
import keypadEnJson from "@/assets/data/keypad-en.json";
import keypadPlJson from "@/assets/data/keypad-pl.json";
import definitionsEnJson from "@/assets/data/definitions-en.json";
import definitionsPlJson from "@/assets/data/definitions-pl.json";
import dictionaryEnJson from "@/assets/data/dictionary-en.json";
import dictionaryPlJson from "@/assets/data/dictionary-pl.json";

// types
import type { SolutionsLanguage } from "@/features/game/domain/models";

// Definitions are build-time assets produced by the seed scripts
const Definitions = Schema.Record(Schema.String, Schema.String);

// Compile each decoder once at module scope; both language assets decode through the same schema
const decodeDefinitions = Schema.decodeSync(Definitions);
const decodeSolutions = Schema.decodeSync(Schema.Array(TheSecretWord));
const decodeKeypad = Schema.decodeSync(Keypad);

const DEFINITIONS_EN = decodeDefinitions(definitionsEnJson);
const DEFINITIONS_PL = decodeDefinitions(definitionsPlJson);

// Validate the smaller build-time assets once at import (fail fast); the dictionaries are trusted as-is
const SOLUTIONS_EN = decodeSolutions(solutionsEnJson);
const SOLUTIONS_PL = decodeSolutions(solutionsPlJson);
const KEYPAD_EN = decodeKeypad(keypadEnJson);
const KEYPAD_PL = decodeKeypad(keypadPlJson);

// Hash the dictionaries once at module scope instead of on every request
const DICTIONARY_EN = HashSet.fromIterable(dictionaryEnJson);
const DICTIONARY_PL = HashSet.fromIterable(dictionaryPlJson);

// The decoded static assets, selected by language; the shape is inferred from `make`
export class GameContent extends Context.Service<GameContent>()("GameContent", {
  // Assets are validated and hashed at import, not inside the layer, so cold-start behaviour is unchanged
  make: Effect.succeed({
    solutions: (solutionsLanguage: SolutionsLanguage) => matchLanguage(solutionsLanguage, SOLUTIONS_EN, SOLUTIONS_PL),
    dictionary: (solutionsLanguage: SolutionsLanguage) => matchLanguage(solutionsLanguage, DICTIONARY_EN, DICTIONARY_PL),
    keypad: (solutionsLanguage: SolutionsLanguage) => matchLanguage(solutionsLanguage, KEYPAD_EN, KEYPAD_PL),

    // `Record.get` returns an `Option`, so a missing definition stays `None` by construction
    definition: (theSecretWord: TheSecretWord, solutionsLanguage: SolutionsLanguage) =>
      Record.get(matchLanguage(solutionsLanguage, DEFINITIONS_EN, DEFINITIONS_PL), theSecretWord),
  } as const),
}) {
  // Production: `make` as-is — its construction has no dependencies to provide
  static readonly layer = Layer.effect(this, this.make);

  // Test-only: empty assets unless a fixture overrides a method, so server tests never load the real dictionaries
  static readonly layerTest = (fixtures: Partial<GameContent["Service"]> = {}) =>
    Layer.succeed(
      GameContent,
      GameContent.of({
        solutions: () => [],
        dictionary: () => HashSet.empty(),
        keypad: () => [],
        definition: () => Option.none(),
        ...fixtures,
      })
    );
}
