// services, features, and other libraries
import { Effect, Layer } from "effect";
import { RpcOverdriveHacks } from "./requests";
import { WordEnrichment } from "@/services/word-enrichment.server";
import { makeRpcHandler } from "@/domain/helpers.server";
import { OpenRouter } from "@/services/open-router.server";

// constants
import { RPC_OVERDRIVE_HACKS_PATH } from "@/domain/constants";

// Enrichment lives behind the service; resolve it once when the layer is built
const RpcOverdriveHacksLayer = RpcOverdriveHacks.toLayer(
  Effect.gen(function* () {
    const enrichment = yield* WordEnrichment;
    const openRouter = yield* OpenRouter;

    return {
      fetchOverride: ({ theSecretWord, wordDefinition, theRiddle, wordleGuesses, solutionsLanguage }) =>
        enrichment.override(theSecretWord, wordDefinition, theRiddle, wordleGuesses, solutionsLanguage),

      fetchOverrideAudio: openRouter.speechAudio,
    };
  })
);

const RpcOverdriveHacksLayerWithServices = RpcOverdriveHacksLayer.pipe(Layer.provide(WordEnrichment.layer), Layer.provide(OpenRouter.layer));

export const handler = makeRpcHandler(RpcOverdriveHacks, RPC_OVERDRIVE_HACKS_PATH, RpcOverdriveHacksLayerWithServices);
