// services, features, and other libraries
import { Array, Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { createEffectLogic } from "@xstate/effect";
import { RpcOverdriveHacksClient } from "@/features/overdrive-hacks/rpc/client";
import { calculateEmpTargets } from "@/features/overdrive-hacks/domain/emp";
import { calculateSonarTarget } from "@/features/overdrive-hacks/domain/sonar";
import { requireHackInput } from "./helpers";
import { WordChallengePeer } from "@/features/game/machines/word-challenge/service";
import { GameDataPeer } from "@/features/game/machines/game-data/service";
import { WordMetaPeer } from "@/features/game/machines/word-meta/service";
import { GameSettingsPeer } from "@/features/settings/machines/game-settings/service";

// types
import type { EffectSourceArgs } from "@xstate/effect";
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

// constants
import { VOWELS_BY_LANGUAGE } from "@/features/overdrive-hacks/domain/constants";

export const actors = {
  applyEmpHackActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { empNukedLetters } }: EffectSourceArgs<ApplyEmpHackInput>) {
      const wordChallenge = yield* WordChallengePeer;
      const gameData = yield* GameDataPeer;
      const theSecretWord = yield* requireHackInput(wordChallenge.theSecretWord, "theSecretWord");
      const wordleGuesses = yield* Atom.get(wordChallenge.wordleGuesses);
      const keypad = yield* requireHackInput(gameData.keypad, "keypad");

      return yield* calculateEmpTargets(theSecretWord, wordleGuesses, keypad, empNukedLetters);
    })
  ),

  applySonarHackActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { sonarReveals } }: EffectSourceArgs<ApplySonarHackInput>) {
      const wordChallenge = yield* WordChallengePeer;
      const settings = yield* GameSettingsPeer;
      const theSecretWord = yield* requireHackInput(wordChallenge.theSecretWord, "theSecretWord");
      const wordleGuesses = yield* Atom.get(wordChallenge.wordleGuesses);
      const solutionsLanguage = yield* Atom.get(settings.solutionsLanguage);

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
      const wordChallenge = yield* WordChallengePeer;
      const wordMeta = yield* WordMetaPeer;
      const settings = yield* GameSettingsPeer;
      const theSecretWord = yield* requireHackInput(wordChallenge.theSecretWord, "theSecretWord");
      const wordDefinition = yield* Atom.get(wordMeta.wordDefinition);
      const theRiddle = yield* Atom.get(wordMeta.theRiddle);
      const wordleGuesses = yield* Atom.get(wordChallenge.wordleGuesses);
      const solutionsLanguage = yield* Atom.get(settings.solutionsLanguage);

      const { fetchOverride } = yield* RpcOverdriveHacksClient;
      return yield* fetchOverride({ theSecretWord, wordDefinition, theRiddle, wordleGuesses, solutionsLanguage });
    })
  ),

  fetchOverrideAudioActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { theOverride } }: EffectSourceArgs<FetchOverrideAudioInput>) {
      const settings = yield* GameSettingsPeer;
      const solutionsLanguage = yield* Atom.get(settings.solutionsLanguage);

      return yield* Option.match(theOverride, {
        onNone: () => Effect.succeedNone,
        onSome: (input) => Effect.flatMap(RpcOverdriveHacksClient, ({ fetchOverrideAudio }) => fetchOverrideAudio({ input, solutionsLanguage })),
      });
    })
  ),
};
