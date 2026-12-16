// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer, Option, Redacted } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { layer as openAiClientLayer } from "@effect/ai-openai-compat/OpenAiClient";
import { layer as openRouterClientLayer } from "@effect/ai-openrouter/OpenRouterClient";
import { AiSwitch } from "@/domain/helpers.server";
import { WordEnrichment } from "@/services/word-enrichment.server";

// types
import type { CreateResponse200 } from "@effect/ai-openai-compat/OpenAiClient";

// The test layer is the seam RPC handler tests resolve `WordEnrichment` through,
// so these tests pin its contract: fixed values by default, fixtures win.
describe("WordEnrichment.layerTest", () => {
  it.effect("returns the fixed enrichment values", () =>
    Effect.gen(function* () {
      const enrichment = yield* WordEnrichment;

      expect(yield* enrichment.riddle("APPLE", "En", Option.none())).toStrictEqual(Option.some("A test riddle."));
      expect(yield* enrichment.override("APPLE", Option.none(), Option.none(), [], "En")).toStrictEqual(Option.some("A test override."));
    }).pipe(Effect.provide(WordEnrichment.layerTest()))
  );

  it.effect("lets a fixture override a method", () =>
    Effect.gen(function* () {
      const enrichment = yield* WordEnrichment;

      expect(yield* enrichment.riddle("APPLE", "En", Option.none())).toStrictEqual(Option.none());
    }).pipe(Effect.provide(WordEnrichment.layerTest({ riddle: () => Effect.succeedNone })))
  );
});

// The real layer reads `AI_SWITCH` once at build time and supplies it to every
// generation. With it off, the AI-off fallback is served without touching the
// provider plan (no request, so the client config can be dummy values)
describe("WordEnrichment.layer", () => {
  it.effect("serves the AI-off fallback when AI_SWITCH is off", () =>
    Effect.gen(function* () {
      const enrichment = yield* WordEnrichment;

      expect(yield* enrichment.riddle("APPLE", "En", Option.none())).toStrictEqual(Option.some("No riddle available in the AI off mode."));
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

// constants
const CLOUDFLARE_AI_URL = "https://ai.test/v1";
const CANNED_RIDDLE = "I show you the world but have no eyes. What am I?";
const CANNED_CLUE = "You are close: think about what hangs on a wall.";

// The single JSON chat completion the faked transport answers with. The provider
// clients decode it with their own schema, so only the fields they read are set
const chatCompletion = (content: string): CreateResponse200 => ({
  id: "chatcmpl-test",
  model: "@cf/google/gemma-4-26b-a4b-it",
  created: 0,
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
});

// Answers every request with the same body and records the URLs it was asked
// for, so a test can tell which provider client actually served the generation
const fakeTransport = (body: string, requestedUrls: Array<string>) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => {
      requestedUrls.push(request.url);
      return Effect.succeed(HttpClientResponse.fromWeb(request, new Response(body, { status: 200, headers: { "content-type": "application/json" } })));
    })
  );

// The HTTP body a provider returns for a structured generation: one chat
// completion whose message content is the requested JSON object
const answerWith = (content: Record<string, string>) => JSON.stringify(chatCompletion(JSON.stringify(content)));

// The real `make` with faked provider transports: the fallback plan, the prompt,
// and the schema all run, so this is the AI-on path the AI-off test never reaches.
// `layerWithoutDependencies` still requires both clients, so dropping one fake is
// a type error — the AI switch is overridden only to pin the mode (its
// `Context.Reference` default already satisfies the requirement)
const withFakeProviders = (body: string, requestedUrls: Array<string>) =>
  WordEnrichment.layerWithoutDependencies.pipe(
    Layer.provide(
      Layer.mergeAll(
        openAiClientLayer({ apiUrl: CLOUDFLARE_AI_URL, apiKey: Redacted.make("test-key") }).pipe(Layer.provide(fakeTransport(body, requestedUrls))),
        openRouterClientLayer({ apiKey: Redacted.make("test-key") }).pipe(Layer.provide(fakeTransport(body, requestedUrls)))
      )
    ),
    Layer.provide(Layer.succeed(AiSwitch, "on"))
  );

// `make` captures the provider clients once and re-supplies them to every
// generation. `ExecutionPlan` types the plan's step layers as `Layer.Any`, so a
// dropped `provideService` still type-checks — only a run can catch it
describe("WordEnrichment.layerWithoutDependencies", () => {
  it.effect("runs the real fallback plan for a riddle", () => {
    const requestedUrls: Array<string> = [];

    return Effect.gen(function* () {
      const enrichment = yield* WordEnrichment;

      expect(yield* enrichment.riddle("APPLE", "En", Option.none())).toStrictEqual(Option.some(CANNED_RIDDLE));

      // The first rung of the ladder is a Cloudflare model, so the request must
      // have gone through the OpenAI-compatible client `make` captured
      expect(requestedUrls).toStrictEqual([`${CLOUDFLARE_AI_URL}/chat/completions`]);
    }).pipe(Effect.provide(withFakeProviders(answerWith({ riddle: CANNED_RIDDLE }), requestedUrls)));
  });

  it.effect("runs the real fallback plan for an override", () => {
    const requestedUrls: Array<string> = [];

    return Effect.gen(function* () {
      const enrichment = yield* WordEnrichment;

      expect(yield* enrichment.override("APPLE", Option.none(), Option.none(), [], "En")).toStrictEqual(Option.some(CANNED_CLUE));
      expect(requestedUrls).toStrictEqual([`${CLOUDFLARE_AI_URL}/chat/completions`]);
    }).pipe(Effect.provide(withFakeProviders(answerWith({ clue: CANNED_CLUE }), requestedUrls)));
  });
});
