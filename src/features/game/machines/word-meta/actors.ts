// services, features, and other libraries
import { Effect, Option, Result } from "effect";
import { Atom } from "effect/reactivity";
import { createEffectLogic } from "@xstate/effect";
import { RpcGameClient } from "@/features/game/rpc/client";
import { gameSettingsSolutionsLanguageAtom } from "@/features/settings/state/game-settings";

// types
import type { EffectSourceArgs } from "@xstate/effect";
import type { SolutionsLanguage, TheSecretWord } from "@/features/game/domain/models";
import type { WordMeta } from "./models";

// The metadata fetches are language-dependent; the settings selector is injected
// so a composition root can read one game instance's settings. Production keeps
// the module-scope default, read per fetch: the settings state module imports
// back into this one, so a load-time read would see it mid-evaluation
export interface WordMetaDeps {
  readonly settingsSolutionsLanguage?: Atom.Atom<SolutionsLanguage>;
}

interface OnLoadingInput {
  theSecretWord: TheSecretWord;
}

interface FetchAudioInput {
  theRiddle: WordMeta["theRiddle"];
  wordDefinition: WordMeta["wordDefinition"];
}

export const makeWordMetaActors = (deps: WordMetaDeps) => ({
  onLoadingActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { theSecretWord } }: EffectSourceArgs<OnLoadingInput>) {
      const solutionsLanguage = yield* Atom.get(deps.settingsSolutionsLanguage ?? gameSettingsSolutionsLanguageAtom);

      // Load both pieces of metadata independently; we use "result" mode so a failure in one request does not interrupt the other request
      const { fetchRiddle, fetchDefinition } = yield* RpcGameClient;
      const { theRiddleResult, wordDefinitionResult } = yield* Effect.all(
        { theRiddleResult: fetchRiddle({ theSecretWord, solutionsLanguage }), wordDefinitionResult: fetchDefinition({ solutionsLanguage, theSecretWord }) },
        { mode: "result", concurrency: 2 }
      );

      const theRiddle = Result.getOrElse(theRiddleResult, Option.none);
      const wordDefinition = Result.getOrElse(wordDefinitionResult, Option.none);

      // Riddles and definitions are optional enrichments; failed requests are converted into Option.none() instead of failing the entire actor
      return { theRiddle, wordDefinition } as const satisfies Omit<WordMeta, "theRiddleAudio" | "wordDefinitionAudio">;
    })
  ),

  fetchAudioActor: createEffectLogic(
    Effect.fnUntraced(function* ({ input: { theRiddle, wordDefinition } }: EffectSourceArgs<FetchAudioInput>) {
      const solutionsLanguage = yield* Atom.get(deps.settingsSolutionsLanguage ?? gameSettingsSolutionsLanguageAtom);

      // Both TTS fetches are independent (inputs already in context), so run them concurrently; we use "result" mode so a failure
      // in one request does not interrupt the other request. Each branch short-circuits to Option.none() when its text is missing
      const { fetchRiddleAudio, fetchWordDefinitionAudio } = yield* RpcGameClient;
      const { theRiddleAudioResult, wordDefinitionAudioResult } = yield* Effect.all(
        {
          theRiddleAudioResult: Option.match(theRiddle, {
            onNone: () => Effect.succeedNone,
            onSome: (input) => fetchRiddleAudio({ input, solutionsLanguage }),
          }),
          wordDefinitionAudioResult: Option.match(wordDefinition, {
            onNone: () => Effect.succeedNone,
            onSome: (input) => fetchWordDefinitionAudio({ input, solutionsLanguage }),
          }),
        },
        { mode: "result", concurrency: 2 }
      );

      const theRiddleAudio = Result.getOrElse(theRiddleAudioResult, Option.none);
      const wordDefinitionAudio = Result.getOrElse(wordDefinitionAudioResult, Option.none);

      return { theRiddleAudio, wordDefinitionAudio } as const satisfies Pick<WordMeta, "theRiddleAudio" | "wordDefinitionAudio">;
    })
  ),
});
