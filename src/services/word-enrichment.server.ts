// services, features, and other libraries
import { Context, Effect, Layer } from "effect";
import { OpenAiClient } from "@effect/ai-openai-compat/OpenAiClient";
import { OpenRouterClient } from "@effect/ai-openrouter/OpenRouterClient";
import { AiClientsWithHttp } from "@/domain/fallback-plan";
import { withAiFallback, AiSwitch, AiSwitchLayer } from "@/domain/helpers.server";
import { generateRiddle } from "@/features/game/domain/riddle";
import { generateOverride } from "@/features/overdrive-hacks/domain/override";

// types
import type { SolutionsLanguage, TheSecretWord } from "@/features/game/domain/models";
import type { WordChallenge } from "@/features/game/machines/word-challenge/models";
import type { WordMeta } from "@/features/game/machines/word-meta/models";

// AI-backed enrichment; the shape is inferred from `make`, which keeps the settle policy and AI-off fallbacks in one place
export class WordEnrichment extends Context.Service<WordEnrichment>()("WordEnrichment", {
  make: Effect.gen(function* () {
    // ExecutionPlan hides the generator's requirement (step layers are `Layer.Any`), so re-provide the captured clients and AI switch per call
    const openAiClient = yield* OpenAiClient;
    const openRouterClient = yield* OpenRouterClient;
    const aiSwitch = yield* AiSwitch;

    const provideDeps = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      effect.pipe(
        Effect.provideService(OpenAiClient, openAiClient),
        Effect.provideService(OpenRouterClient, openRouterClient),
        Effect.provideService(AiSwitch, aiSwitch)
      );

    return {
      riddle: (theSecretWord: TheSecretWord, solutionsLanguage: SolutionsLanguage, wordDefinition: WordMeta["wordDefinition"]) =>
        provideDeps(
          withAiFallback(generateRiddle(theSecretWord, solutionsLanguage, wordDefinition), Effect.succeedSome("No riddle available in the AI off mode."))
        ),

      override: (
        theSecretWord: TheSecretWord,
        wordDefinition: WordMeta["wordDefinition"],
        theRiddle: WordMeta["theRiddle"],
        wordleGuesses: WordChallenge["wordleGuesses"],
        solutionsLanguage: SolutionsLanguage
      ) =>
        provideDeps(
          withAiFallback(
            generateOverride(theSecretWord, wordDefinition, theRiddle, wordleGuesses, solutionsLanguage),
            Effect.succeedSome("No override available in the AI off mode.")
          )
        ),
    } as const;
  }),
}) {
  // Production: `make` with its clients wired in — `Layer<WordEnrichment, ConfigError, never>`
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(AiClientsWithHttp), Layer.provide(AiSwitchLayer));

  // Same `make` with the clients left open, so a test that forgets a fake fails to compile — `Layer<WordEnrichment, never, OpenAiClient | OpenRouterClient>`
  static readonly layerWithoutDependencies = Layer.effect(this, this.make);

  // Test-only: fixed values, so handler tests never touch the network, providers, or API keys
  static readonly layerTest = (fixtures: Partial<WordEnrichment["Service"]> = {}) =>
    Layer.succeed(
      WordEnrichment,
      WordEnrichment.of({
        riddle: () => Effect.succeedSome("A test riddle."),
        override: () => Effect.succeedSome("A test override."),
        ...fixtures,
      })
    );
}
