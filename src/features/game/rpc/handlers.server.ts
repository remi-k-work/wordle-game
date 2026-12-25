// services, features, and other libraries
import { Effect, Layer, Option, String } from "effect";
import { RpcGame } from "./requests";
import { GameContent } from "@/features/game/services/game-content";
import { WordEnrichment } from "@/services/word-enrichment.server";
import { formatTextForTTS } from "@/domain/formatters";
import { makeRpcHandler } from "@/domain/helpers.server";
import { OpenRouter } from "@/services/open-router.server";

// constants
import { RPC_GAME_PATH } from "@/domain/constants";

// Content and AI enrichment both live behind services; resolve them once when the layer is built
const RpcGameLayer = RpcGame.toLayer(
  Effect.gen(function* () {
    const content = yield* GameContent;
    const enrichment = yield* WordEnrichment;
    const openRouter = yield* OpenRouter;

    return {
      fetchSolutions: ({ solutionsLanguage }) => Effect.succeedSome(content.solutions(solutionsLanguage)),

      // This is the more forgiving dictionary of valid words we can enter (no lemmas only) (HashSet for O(1) lookups)
      fetchDictionary: ({ solutionsLanguage }) => Effect.succeedSome(content.dictionary(solutionsLanguage)),
      fetchKeypad: ({ solutionsLanguage }) => Effect.succeedSome(content.keypad(solutionsLanguage)),

      fetchRiddle: ({ theSecretWord, solutionsLanguage }) =>
        enrichment.riddle(theSecretWord, solutionsLanguage, content.definition(theSecretWord, solutionsLanguage)),

      fetchDefinition: ({ solutionsLanguage, theSecretWord }) =>
        Effect.succeed(
          // A definition of only markdown/whitespace normalizes to "", which would
          // violate the declared success schema (`Option(NonEmpty)`): `liftPredicate`
          // drops it so the client decodes a plain None (same policy the AI path applies)
          Option.flatMap(content.definition(theSecretWord, solutionsLanguage), (definition) =>
            Option.liftPredicate(formatTextForTTS(definition), String.isNonEmpty)
          )
        ),

      fetchRiddleAudio: openRouter.speechAudio,
      fetchWordDefinitionAudio: openRouter.speechAudio,
    };
  })
);

const RpcGameLayerWithServices = RpcGameLayer.pipe(Layer.provide(WordEnrichment.layer), Layer.provide(OpenRouter.layer), Layer.provide(GameContent.layer));

export const handler = makeRpcHandler(RpcGame, RPC_GAME_PATH, RpcGameLayerWithServices);
