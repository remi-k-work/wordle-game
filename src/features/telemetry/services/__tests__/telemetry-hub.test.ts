// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Context, Effect, Exit, Layer, PubSub, Scope, Tracer } from "effect";
import { TelemetryHub } from "@/features/telemetry/services/telemetry-hub";

// The hub's PubSub stores `Tracer.Span`s, not arbitrary values, so a test needs a
// real span to publish: a throwaway tracer that records the spans Effect creates.
const makeCaptureTracer = (spans: Array<Tracer.Span>) =>
  Tracer.make({
    span: (options) => {
      const span = new Tracer.NativeSpan(options);
      spans.push(span);
      return span;
    },
  });

// The test layer only has to expose a working PubSub; these tests pin that a span
// published through it reaches a subscriber.
describe("TelemetryHub.layerTest", () => {
  it.effect("delivers a published span to a subscriber", () =>
    Effect.gen(function* () {
      const { spanPubSub } = yield* TelemetryHub;
      const subscription = yield* PubSub.subscribe(spanPubSub);

      // Subscribe before publishing (a PubSub delivers only to current subscribers)
      const spans: Array<Tracer.Span> = [];
      yield* Effect.succeed("ok").pipe(Effect.withSpan("telemetry-hub-test-span"), Effect.provideService(Tracer.Tracer, makeCaptureTracer(spans)));

      expect(spans).toHaveLength(1);
      const span = spans[0];
      expect(span.name).toBe("telemetry-hub-test-span");

      yield* PubSub.publish(spanPubSub, span);
      const received = yield* PubSub.take(subscription);

      expect(received).toBe(span);
    }).pipe(Effect.provide(TelemetryHub.layerTest))
  );
});

// The real `make`, not a copy: the same construction the runtime uses, with the
// PubSub's shutdown tied to the layer's scope.
describe("TelemetryHub.layer", () => {
  it.effect("delivers a published span to a subscriber", () =>
    Effect.gen(function* () {
      const { spanPubSub } = yield* TelemetryHub;
      const subscription = yield* PubSub.subscribe(spanPubSub);

      const spans: Array<Tracer.Span> = [];
      yield* Effect.succeed("ok").pipe(Effect.withSpan("telemetry-hub-live-span"), Effect.provideService(Tracer.Tracer, makeCaptureTracer(spans)));

      expect(spans).toHaveLength(1);
      yield* PubSub.publish(spanPubSub, spans[0]);
      const received = yield* PubSub.take(subscription);

      expect(received).toBe(spans[0]);
    }).pipe(Effect.provide(TelemetryHub.layer))
  );

  it.effect("shuts the PubSub down when the layer's scope closes", () =>
    Effect.gen(function* () {
      // A dedicated scope so the test can close it and observe the finalizer
      const scope = yield* Scope.make();
      const context = yield* Layer.build(TelemetryHub.layer).pipe(Scope.provide(scope));
      const { spanPubSub } = Context.get(context, TelemetryHub);

      expect(yield* PubSub.isShutdown(spanPubSub)).toBe(false);

      yield* Scope.close(scope, Exit.void);

      expect(yield* PubSub.isShutdown(spanPubSub)).toBe(true);
    })
  );
});
