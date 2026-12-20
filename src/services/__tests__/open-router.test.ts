import { assert, describe, it } from "@effect/vitest";
import { ConfigProvider, Effect, Fiber, Layer, Option } from "effect";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";
import { OpenRouter } from "@/services/open-router.server";
import { fakeHttpClient } from "./fake-http-client";
import type { FakeHttpClient } from "./fake-http-client";

const OPENROUTER_SPEECH_URL = "https://openrouter.ai/api/v1/audio/speech";
const FAKE_RESPONSE_AUDIO = Uint8Array.from([0x49, 0x44, 0x33, 0x04, 0x05]);

const withFakeHttp = (transport: FakeHttpClient) =>
  OpenRouter.layerWithoutDependencies.pipe(
    Layer.provide(transport.layer),
    Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENROUTER_API_KEY: "test-key" })))
  );

describe("OpenRouter.layerWithoutDependencies", () => {
  it.effect("maps the speech request and returns the audio plus the generation id", () => {
    const transport = fakeHttpClient(() => new Response(FAKE_RESPONSE_AUDIO, { status: 200, headers: { "x-generation-id": "gen-1" } }));

    return Effect.gen(function* () {
      const { generateSpeech } = yield* OpenRouter;
      const { audioData, generationId } = yield* generateSpeech({ input: "  hello  " });

      assert.deepStrictEqual(audioData, FAKE_RESPONSE_AUDIO);
      assert.deepStrictEqual(generationId, Option.some("gen-1"));

      assert.lengthOf(transport.requests, 1);
      const [request] = transport.requests;
      assert.strictEqual(request.method, "POST");
      assert.strictEqual(request.url, OPENROUTER_SPEECH_URL);
      assert.deepStrictEqual(Headers.get(request.headers, "authorization"), Option.some("Bearer test-key"));
      assert.deepStrictEqual(Headers.get(request.headers, "accept"), Option.some("application/json"));

      const sentBody = request.body;
      assert.strictEqual(sentBody._tag, "Uint8Array");
      if (sentBody._tag === "Uint8Array") {
        assert.deepStrictEqual(JSON.parse(sentBody.text ?? "null"), { model: "fish-audio/s2.1-pro-free:free", input: "hello", response_format: "mp3" });
      }
    }).pipe(Effect.provide(withFakeHttp(transport)));
  });

  it.effect("reports no generation id when the upstream omits the header", () => {
    const transport = fakeHttpClient(() => new Response(FAKE_RESPONSE_AUDIO, { status: 200 }));

    return Effect.gen(function* () {
      const { generateSpeech } = yield* OpenRouter;
      const { generationId } = yield* generateSpeech({ input: "hello" });

      assert.deepStrictEqual(generationId, Option.none());
    }).pipe(Effect.provide(withFakeHttp(transport)));
  });

  it.effect("retries a transient response and returns the retried result", () =>
    Effect.gen(function* () {
      const transport = fakeHttpClient((callIndex) =>
        callIndex === 0
          ? new Response("upstream unavailable", { status: 503 })
          : new Response(FAKE_RESPONSE_AUDIO, { status: 200, headers: { "x-generation-id": "gen-2" } })
      );

      const fiber = yield* Effect.gen(function* () {
        const { generateSpeech } = yield* OpenRouter;
        return yield* generateSpeech({ input: "hello" });
      }).pipe(Effect.provide(withFakeHttp(transport)), Effect.forkChild);

      yield* TestClock.adjust("1 second");

      const { audioData, generationId } = yield* Fiber.join(fiber);

      assert.lengthOf(transport.requests, 2);
      assert.deepStrictEqual(audioData, FAKE_RESPONSE_AUDIO);
      assert.deepStrictEqual(generationId, Option.some("gen-2"));
    })
  );
});
