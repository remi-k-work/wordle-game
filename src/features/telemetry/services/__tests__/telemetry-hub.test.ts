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

// The test layer and the real construction share one PubSub contract, so the fan-out assertion is shared too
const fansOutPublishedSpan = (spanName: string) =>
  Effect.gen(function* () {
    const { spanPubSub } = yield* TelemetryHub;
    const first = yield* PubSub.subscribe(spanPubSub);
    const second = yield* PubSub.subscribe(spanPubSub);

    // Subscribe before publishing (a PubSub delivers only to current subscribers)
    const spans: Array<Tracer.Span> = [];
    yield* Effect.succeed("ok").pipe(Effect.withSpan(spanName), Effect.provideService(Tracer.Tracer, makeCaptureTracer(spans)));

    expect(spans).toHaveLength(1);
    const span = spans[0];
    expect(span.name).toBe(spanName);

    yield* PubSub.publish(spanPubSub, span);
    expect(yield* PubSub.take(first)).toBe(span);
    expect(yield* PubSub.take(second)).toBe(span);
  });

describe("TelemetryHub.layerTest", () => {
  it.effect("fans a published span out to every subscriber", () =>
    fansOutPublishedSpan("telemetry-hub-test-span").pipe(Effect.provide(TelemetryHub.layerTest))
  );
});

// The real `make`, built through `layer` exactly as production does
describe("TelemetryHub.layer", () => {
  it.effect("fans a published span out to every subscriber on the real construction", () =>
    fansOutPublishedSpan("telemetry-hub-live-span").pipe(Effect.provide(TelemetryHub.layer))
  );

  it.effect("shuts the PubSub down when the layer's scope closes", () =>
    Effect.gen(function* () {
      // A dedicated scope so the test can close it and observe the finalizer
      const scope = yield* Scope.make();
      // Close it on any exit, so a failing assertion cannot leak the PubSub
      yield* Effect.addFinalizer(() => Scope.close(scope, Exit.void));

      const context = yield* Layer.build(TelemetryHub.layer).pipe(Scope.provide(scope));
      const { spanPubSub } = Context.get(context, TelemetryHub);

      expect(yield* PubSub.isShutdown(spanPubSub)).toBe(false);

      yield* Scope.close(scope, Exit.void);

      expect(yield* PubSub.isShutdown(spanPubSub)).toBe(true);
    })
  );
});
