import { assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Option, Redacted } from "effect";
import { layer as openAiClientLayer } from "@effect/ai-openai-compat/OpenAiClient";
import { layer as openRouterClientLayer } from "@effect/ai-openrouter/OpenRouterClient";
import { AiSwitch } from "@/domain/helpers.server";
import { WordEnrichment } from "@/services/word-enrichment.server";
import { fakeHttpClient } from "./fake-http-client";
import type { CreateResponse200 } from "@effect/ai-openai-compat/OpenAiClient";

describe("WordEnrichment.layer", () => {
  it.effect("serves the AI-off fallback when AI_SWITCH is off", () =>
    Effect.gen(function* () {
      const enrichment = yield* WordEnrichment;

      assert.deepStrictEqual(yield* enrichment.riddle("APPLE", "En", Option.none()), Option.some("No riddle available in the AI off mode."));
    }).pipe(
      Effect.provide(
        WordEnrichment.layer.pipe(
          Layer.provide(
            ConfigProvider.layer(
              ConfigProvider.fromUnknown({
                AI_SWITCH: "off",
                OPENROUTER_API_KEY: "test-key",
                CLOUDFLARE_WORKERS_AI_API_TOKEN: "test-token",
                CLOUDFLARE_ACCOUNT_ID: "test-account",
              })
            )
          )
        )
      )
    )
  );
});

const CLOUDFLARE_AI_URL = "https://ai.test/v1";
const CANNED_RIDDLE = "I show you the world but have no eyes. What am I?";
const CANNED_CLUE = "You are close: think about what hangs on a wall.";

const chatCompletion = (content: string): CreateResponse200 => ({
  id: "chatcmpl-test",
  model: "@cf/google/gemma-4-26b-a4b-it",
  created: 0,
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
});

const answerWith = (content: Record<string, string>) => JSON.stringify(chatCompletion(JSON.stringify(content)));

const withFakeProviders = (body: string) => {
  const transport = fakeHttpClient(() => new Response(body, { status: 200, headers: { "content-type": "application/json" } }));

  return {
    layer: WordEnrichment.layerWithoutDependencies.pipe(
      Layer.provide(
        Layer.mergeAll(
          openAiClientLayer({ apiUrl: CLOUDFLARE_AI_URL, apiKey: Redacted.make("test-key") }).pipe(Layer.provide(transport.layer)),
          openRouterClientLayer({ apiKey: Redacted.make("test-key") }).pipe(Layer.provide(transport.layer))
        )
      ),
      Layer.provide(Layer.succeed(AiSwitch, "on"))
    ),
    transport,
  };
};

describe("WordEnrichment.layerWithoutDependencies", () => {
  it.effect("runs the real fallback plan for a riddle", () => {
    const { layer, transport } = withFakeProviders(answerWith({ riddle: CANNED_RIDDLE }));

    return Effect.gen(function* () {
      const enrichment = yield* WordEnrichment;

      assert.deepStrictEqual(yield* enrichment.riddle("APPLE", "En", Option.none()), Option.some(CANNED_RIDDLE));

      assert.deepStrictEqual(
        transport.requests.map((request) => request.url),
        [`${CLOUDFLARE_AI_URL}/chat/completions`]
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("runs the real fallback plan for an override", () => {
    const { layer, transport } = withFakeProviders(answerWith({ clue: CANNED_CLUE }));

    return Effect.gen(function* () {
      const enrichment = yield* WordEnrichment;

      assert.deepStrictEqual(yield* enrichment.override("APPLE", Option.none(), Option.none(), [], "En"), Option.some(CANNED_CLUE));
      assert.deepStrictEqual(
        transport.requests.map((request) => request.url),
        [`${CLOUDFLARE_AI_URL}/chat/completions`]
      );
    }).pipe(Effect.provide(layer));
  });
});
