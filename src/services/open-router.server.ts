// services, features, and other libraries
import { Config, Context, Effect, flow, Layer, Option, Random, Schedule, Schema } from "effect";
import { FetchHttpClient, Headers, HttpClient, HttpClientRequest } from "effect/http";
import { SpeechRequest } from "@/domain/models";
import { OpenRouterError } from "@/domain/errors";
import { degradeToNone } from "@/domain/helpers";

// types
import type { HttpClientError } from "effect/http";
import type { SolutionsLanguage } from "@/features/game/domain/models";

// constants
import { VOICES_PL } from "@/domain/constants";

// Compiled once at module scope instead of on every speech request (js-cache-function-results)
const decodeSpeechRequest = Schema.decodeEffect(SpeechRequest);
const isOpenRouterError = Schema.is(OpenRouterError);

// The fixed bytes `OpenRouter.layerTest` returns (an MP3 "ID3" tag header), so a test can assert the exact audio
export const TEST_SPEECH_AUDIO = Uint8Array.from([0x49, 0x44, 0x33, 0x03]);

// Surface the upstream status + body (e.g. rate-limit details) instead of burying them in `cause`
const toOpenRouterError = (clientError: HttpClientError.HttpClientError): Effect.Effect<never, OpenRouterError> =>
  Option.fromUndefinedOr(clientError.response).pipe(
    Option.match({
      onNone: () => new OpenRouterError({ cause: clientError }),
      onSome: (errorResponse) =>
        errorResponse.text.pipe(
          Effect.orElseSucceed(() => "<unreadable body>"),
          // A `Schema.TaggedError` is itself a failing Effect, so yielding it short-circuits the pipeline
          Effect.flatMap((responseBody) => new OpenRouterError({ cause: clientError, status: errorResponse.status, responseBody }))
        ),
    })
  );

// The shape is inferred from `make`, so the client wiring and the request mapping stay in one place
export class OpenRouter extends Context.Service<OpenRouter>()("OpenRouter", {
  make: Effect.gen(function* () {
    const apiKey = yield* Config.Redacted("OPENROUTER_API_KEY");

    // Configure common client settings, base URL, auth, and retry policies
    const client = (yield* HttpClient.HttpClient).pipe(
      HttpClient.mapRequest(
        flow(HttpClientRequest.prependUrl("https://openrouter.ai/api/v1"), HttpClientRequest.bearerToken(apiKey), HttpClientRequest.acceptJson)
      ),
      HttpClient.filterStatusOk,
      HttpClient.retryTransient({ schedule: Schedule.exponential("100 millis"), times: 3 })
    );

    // Text-to-speech effect execution
    const generateSpeech = Effect.fn("generateSpeech")(
      function* ({ input, voice }: { readonly input: string; readonly voice?: string }) {
        // Decode and validate the text and optional voice at the service boundary (`voice` is forwarded as-is)
        const speechRequest = yield* decodeSpeechRequest({ input, voice });

        // Execute request
        const request = yield* HttpClientRequest.post("/audio/speech").pipe(HttpClientRequest.bodyJson(speechRequest));
        const response = yield* client.execute(request).pipe(Effect.catchTag("HttpClientError", toOpenRouterError));

        // Decode response body as ArrayBuffer using the getter on the response object
        const arrayBuffer = yield* response.arrayBuffer;

        // View the ArrayBuffer as a plain Uint8Array (the wire format of WordMeta's audio fields)
        const audioData = new Uint8Array(arrayBuffer);

        // `Headers.get` returns a None for a missing header, unlike a present-typed index access
        const generationId = Headers.get(response.headers, "x-generation-id");

        return { audioData, generationId } as const;
      },
      Effect.mapError((error) => (isOpenRouterError(error) ? error : new OpenRouterError({ cause: error })))
    );

    return { generateSpeech } as const;
  }),
}) {
  // Production: `make` with the fetch client wired in
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(FetchHttpClient.layer));

  // Same `make` with the HTTP client left open, so a test that forgets a fake fails to compile
  static readonly layerWithoutDependencies = Layer.effect(this, this.make);

  // Test-only: fixed audio and no generation id, so handler and graph tests never touch the network
  static readonly layerTest = Layer.succeed(
    OpenRouter,
    OpenRouter.of({
      generateSpeech: () => Effect.succeed({ audioData: TEST_SPEECH_AUDIO, generationId: Option.none() }),
    })
  );
}

// Shared TTS-audio RPC handler: pick a Polish voice for Pl, OpenRouter's default for En, and degrade failures to Option.none()
export const fetchSpeechAudio = Effect.fnUntraced(function* ({ input, solutionsLanguage }: { input: string; solutionsLanguage: SolutionsLanguage }) {
  const { generateSpeech } = yield* OpenRouter;

  // OpenRouter's default voice is used for English; pick a random recommended Polish voice otherwise
  const voice = solutionsLanguage === "En" ? undefined : yield* Random.choice(VOICES_PL);
  const { audioData } = yield* generateSpeech({ input, voice });

  return Option.some(audioData);
}, degradeToNone);
