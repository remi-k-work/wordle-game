// services, features, and other libraries
import { Array, Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { createEffectLogic } from "@xstate/effect";
import { RpcOverdriveHacksClient } from "@/features/overdrive-hacks/rpc/client";
import { calculateEmpTargets } from "@/features/overdrive-hacks/domain/emp";
import { calculateSonarTarget } from "@/features/overdrive-hacks/domain/sonar";
import { requireHackInput } from "./helpers";

// types
import type { EffectSourceArgs } from "@xstate/effect";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { GameData } from "@/features/game/machines/game-data/models";
import type { WordChallenge } from "@/features/game/machines/word-challenge/models";
import type { WordMeta } from "@/features/game/machines/word-meta/models";
import type { OverdriveHacks } from "./models";

interface ApplyEmpHackInput {
  empNukedLetters: OverdriveHacks["empNukedLetters"];
}

interface ApplySonarHackInput {
  sonarReveals: OverdriveHacks["sonarReveals"];
}

interface FetchOverrideAudioInput {
  theOverride: OverdriveHacks["theOverride"];
}

// The hack actors compute from the puzzle's current state: the secret word, the
// guesses, the keypad, the word metadata, and the instance's language. All are
// injected, so the machine module has no state imports and a composition root
// can point one game instance's hacks at that instance. Value types come from
// the owning machine models, so the selectors stay the single source of truth.
export interface OverdriveHacksActorsDeps {
  readonly theSecretWord: Atom.Atom<WordChallenge["theSecretWord"]>;
  readonly wordleGuesses: Atom.Atom<WordChallenge["wordleGuesses"]>;
  readonly keypad: Atom.Atom<GameData["keypad"]>;
  readonly theRiddle: Atom.Atom<WordMeta["theRiddle"]>;
  readonly wordDefinition: Atom.Atom<WordMeta["wordDefinition"]>;
  readonly settingsSolutionsLanguage: Atom.Atom<SolutionsLanguage>;
}

// constants
import { VOWELS_BY_LANGUAGE } from "@/features/overdrive-hacks/domain/constants";

export const makeOverdriveHacksActors = (deps: OverdriveHacksActorsDeps) => ({
  applyEmpHackActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { empNukedLetters } }: EffectSourceArgs<ApplyEmpHackInput>) {
      const theSecretWord = yield* requireHackInput(deps.theSecretWord, "theSecretWord");
      const wordleGuesses = yield* Atom.get(deps.wordleGuesses);
      const keypad = yield* requireHackInput(deps.keypad, "keypad");

      return yield* calculateEmpTargets(theSecretWord, wordleGuesses, keypad, empNukedLetters);
    })
  ),

  applySonarHackActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { sonarReveals } }: EffectSourceArgs<ApplySonarHackInput>) {
      const theSecretWord = yield* requireHackInput(deps.theSecretWord, "theSecretWord");
      const wordleGuesses = yield* Atom.get(deps.wordleGuesses);
      const solutionsLanguage = yield* Atom.get(deps.settingsSolutionsLanguage);

      return yield* calculateSonarTarget(
        theSecretWord,
        wordleGuesses,
        VOWELS_BY_LANGUAGE[solutionsLanguage],
        Array.map(sonarReveals, (reveal) => reveal.vowel)
      );
    })
  ),

  applyOverrideHackActor: createEffectLogic(
    Effect.fnUntraced(function* () {
      const theSecretWord = yield* requireHackInput(deps.theSecretWord, "theSecretWord");
      const wordDefinition = yield* Atom.get(deps.wordDefinition);
      const theRiddle = yield* Atom.get(deps.theRiddle);
      const wordleGuesses = yield* Atom.get(deps.wordleGuesses);
      const solutionsLanguage = yield* Atom.get(deps.settingsSolutionsLanguage);

      const { fetchOverride } = yield* RpcOverdriveHacksClient;
      return yield* fetchOverride({ theSecretWord, wordDefinition, theRiddle, wordleGuesses, solutionsLanguage });
    })
  ),

  fetchOverrideAudioActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { theOverride } }: EffectSourceArgs<FetchOverrideAudioInput>) {
      const solutionsLanguage = yield* Atom.get(deps.settingsSolutionsLanguage);

      return yield* Option.match(theOverride, {
        onNone: () => Effect.succeedNone,
        onSome: (input) => Effect.flatMap(RpcOverdriveHacksClient, ({ fetchOverrideAudio }) => fetchOverrideAudio({ input, solutionsLanguage })),
      });
    })
  ),
});
