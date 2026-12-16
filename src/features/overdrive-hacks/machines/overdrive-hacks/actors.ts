// services, features, and other libraries
import { Array, Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { createEffectLogic } from "@xstate/effect";
import { RpcOverdriveHacksClient } from "@/features/overdrive-hacks/rpc/client";
import { gameSettingsSolutionsLanguageAtom } from "@/features/settings/state/game-settings";
import { wordChallengeTheSecretWordAtom, wordChallengeWordleGuessesAtom } from "@/features/game/state/word-challenge";
import { gameDataKeypadAtom } from "@/features/game/state/game-data";
import { wordMetaTheRiddleAtom, wordMetaWordDefinitionAtom } from "@/features/game/state/word-meta";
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
// injected so a composition root can read one game instance's machines;
// production keeps the module-scope selectors, resolved per actor run because
// those state modules import back into this one and would otherwise be seen
// mid-evaluation (see the cycle note in `commands.ts`)
export interface OverdriveHacksActorsDeps {
  readonly theSecretWord?: Atom.Atom<WordChallenge["theSecretWord"]>;
  readonly wordleGuesses?: Atom.Atom<WordChallenge["wordleGuesses"]>;
  readonly keypad?: Atom.Atom<GameData["keypad"]>;
  readonly theRiddle?: Atom.Atom<WordMeta["theRiddle"]>;
  readonly wordDefinition?: Atom.Atom<WordMeta["wordDefinition"]>;
  readonly settingsSolutionsLanguage?: Atom.Atom<SolutionsLanguage>;
}

// constants
import { VOWELS_BY_LANGUAGE } from "@/features/overdrive-hacks/domain/constants";

export const makeOverdriveHacksActors = (deps: OverdriveHacksActorsDeps) => ({
  applyEmpHackActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { empNukedLetters } }: EffectSourceArgs<ApplyEmpHackInput>) {
      const theSecretWord = yield* requireHackInput(deps.theSecretWord ?? wordChallengeTheSecretWordAtom, "theSecretWord");
      const wordleGuesses = yield* Atom.get(deps.wordleGuesses ?? wordChallengeWordleGuessesAtom);
      const keypad = yield* requireHackInput(deps.keypad ?? gameDataKeypadAtom, "keypad");

      return yield* calculateEmpTargets(theSecretWord, wordleGuesses, keypad, empNukedLetters);
    })
  ),

  applySonarHackActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { sonarReveals } }: EffectSourceArgs<ApplySonarHackInput>) {
      const theSecretWord = yield* requireHackInput(deps.theSecretWord ?? wordChallengeTheSecretWordAtom, "theSecretWord");
      const wordleGuesses = yield* Atom.get(deps.wordleGuesses ?? wordChallengeWordleGuessesAtom);
      const solutionsLanguage = yield* Atom.get(deps.settingsSolutionsLanguage ?? gameSettingsSolutionsLanguageAtom);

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
      const theSecretWord = yield* requireHackInput(deps.theSecretWord ?? wordChallengeTheSecretWordAtom, "theSecretWord");
      const wordDefinition = yield* Atom.get(deps.wordDefinition ?? wordMetaWordDefinitionAtom);
      const theRiddle = yield* Atom.get(deps.theRiddle ?? wordMetaTheRiddleAtom);
      const wordleGuesses = yield* Atom.get(deps.wordleGuesses ?? wordChallengeWordleGuessesAtom);
      const solutionsLanguage = yield* Atom.get(deps.settingsSolutionsLanguage ?? gameSettingsSolutionsLanguageAtom);

      const { fetchOverride } = yield* RpcOverdriveHacksClient;
      return yield* fetchOverride({ theSecretWord, wordDefinition, theRiddle, wordleGuesses, solutionsLanguage });
    })
  ),

  fetchOverrideAudioActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { theOverride } }: EffectSourceArgs<FetchOverrideAudioInput>) {
      const solutionsLanguage = yield* Atom.get(deps.settingsSolutionsLanguage ?? gameSettingsSolutionsLanguageAtom);

      return yield* Option.match(theOverride, {
        onNone: () => Effect.succeedNone,
        onSome: (input) => Effect.flatMap(RpcOverdriveHacksClient, ({ fetchOverrideAudio }) => fetchOverrideAudio({ input, solutionsLanguage })),
      });
    })
  ),
});
