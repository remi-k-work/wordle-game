// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Fiber, Layer, Option } from "effect";
import { Headers } from "effect/http";
import { TestClock } from "effect/testing";
import { fetchSpeechAudio, OpenRouter, TEST_SPEECH_AUDIO } from "@/services/open-router.server";
import { fakeHttpClient } from "./fake-http-client";

// types
import type { FakeHttpClient } from "./fake-http-client";

// constants
const OPENROUTER_SPEECH_URL = "https://openrouter.ai/api/v1/audio/speech";
const FAKE_RESPONSE_AUDIO = Uint8Array.from([0x49, 0x44, 0x33, 0x04, 0x05]);

// A dummy key never reaches the network: the faked transport answers first.
// `ConfigProvider` is a reference with an env default, so it is provided
// explicitly to keep the test off `process.env`
const withFakeHttp = (transport: FakeHttpClient) =>
  OpenRouter.layerWithoutDependencies.pipe(
    Layer.provide(transport.layer),
    Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({ OPENROUTER_API_KEY: "test-key" })))
  );

// The test layer is the seam every speech-capable handler resolves `OpenRouter`
// through, so these tests pin its contract: fixed audio, no generation id, and
// that `fetchSpeechAudio` still turns the audio into an `Option.some`.
describe("OpenRouter.layerTest", () => {
  it.effect("returns the fixed audio and no generation id", () =>
    Effect.gen(function* () {
      const { generateSpeech } = yield* OpenRouter;
      const { audioData, generationId } = yield* generateSpeech({ input: "hello" });

      expect(audioData).toStrictEqual(TEST_SPEECH_AUDIO);
      expect(generationId).toStrictEqual(Option.none());
    }).pipe(Effect.provide(OpenRouter.layerTest))
  );

  it.effect("carries the fixed audio through fetchSpeechAudio", () =>
    Effect.gen(function* () {
      // The En path skips `Random.choice`, keeping the assertion deterministic
      const audio = yield* fetchSpeechAudio({ input: "hello", solutionsLanguage: "En" });

      expect(audio).toStrictEqual(Option.some(TEST_SPEECH_AUDIO));
    }).pipe(Effect.provide(OpenRouter.layerTest))
  );
});

// The real `make` over a faked HTTP client: config reading, the request mapping
// (base URL, bearer token, JSON body), retry, and the generation-id read all run
describe("OpenRouter.layerWithoutDependencies", () => {
  it.effect("maps the speech request and returns the audio plus the generation id", () => {
    const transport = fakeHttpClient(() => new Response(FAKE_RESPONSE_AUDIO, { status: 200, headers: { "x-generation-id": "gen-1" } }));

    return Effect.gen(function* () {
      const { generateSpeech } = yield* OpenRouter;
      const { audioData, generationId } = yield* generateSpeech({ input: "  hello  " });

      expect(audioData).toStrictEqual(FAKE_RESPONSE_AUDIO);
      expect(generationId).toStrictEqual(Option.some("gen-1"));

      expect(transport.requests).toHaveLength(1);
      const [request] = transport.requests;
      expect(request.method).toBe("POST");
      expect(request.url).toBe(OPENROUTER_SPEECH_URL);
      expect(Headers.get(request.headers, "authorization")).toStrictEqual(Option.some("Bearer test-key"));
      expect(Headers.get(request.headers, "accept")).toStrictEqual(Option.some("application/json"));

      // The decode trims the input and fills the schema defaults before it is sent
      const sentBody = request.body;
      expect(sentBody._tag).toBe("Uint8Array");
      if (sentBody._tag === "Uint8Array") {
        expect(JSON.parse(sentBody.text ?? "null")).toStrictEqual({ model: "fish-audio/s2.1-pro-free:free", input: "hello", response_format: "mp3" });
      }
    }).pipe(Effect.provide(withFakeHttp(transport)));
  });

  it.effect("reports no generation id when the upstream omits the header", () => {
    const transport = fakeHttpClient(() => new Response(FAKE_RESPONSE_AUDIO, { status: 200 }));

    return Effect.gen(function* () {
      const { generateSpeech } = yield* OpenRouter;
      const { generationId } = yield* generateSpeech({ input: "hello" });

      expect(generationId).toStrictEqual(Option.none());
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

      // The retry schedule sleeps on the virtual clock, so advance past the backoff
      yield* TestClock.adjust("1 second");

      const { audioData, generationId } = yield* Fiber.join(fiber);

      expect(transport.requests).toHaveLength(2);
      expect(audioData).toStrictEqual(FAKE_RESPONSE_AUDIO);
      expect(generationId).toStrictEqual(Option.some("gen-2"));
    })
  );
});
