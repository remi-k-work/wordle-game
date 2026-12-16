// services, features, and other libraries
import { Effect, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";

// types
import type { HttpClientRequest } from "effect/http";

// A faked `HttpClient` transport shared by service tests: `respond(callIndex)` picks each response and every request is recorded
export interface FakeHttpClient {
  readonly layer: Layer.Layer<HttpClient.HttpClient>;
  readonly requests: ReadonlyArray<HttpClientRequest.HttpClientRequest>;
}

export const fakeHttpClient = (respond: (callIndex: number) => Response): FakeHttpClient => {
  const requests: Array<HttpClientRequest.HttpClientRequest> = [];

  const layer = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => {
      const callIndex = requests.length;
      requests.push(request);
      return Effect.succeed(HttpClientResponse.fromWeb(request, respond(callIndex)));
    })
  );

  return { layer, requests };
};
