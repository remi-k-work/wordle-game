// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Context, Effect, Exit, Layer, PubSub, Scope, Tracer } from "effect";
import { TelemetryHub } from "@/features/telemetry/services/telemetry-hub";

const makeCaptureTracer = (spans: Array<Tracer.Span>) =>
  Tracer.make({
    span: (options) => {
      const span = new Tracer.NativeSpan(options);
      spans.push(span);
      return span;
    },
  });

const fansOutPublishedSpan = (spanName: string) =>
  Effect.gen(function* () {
    const { spanPubSub } = yield* TelemetryHub;
    const first = yield* PubSub.subscribe(spanPubSub);
    const second = yield* PubSub.subscribe(spanPubSub);

    // Subscribe before publishing (a PubSub delivers only to current subscribers)
    const spans: Array<Tracer.Span> = [];
    yield* Effect.succeed("ok").pipe(Effect.withSpan(spanName), Effect.provideService(Tracer.Tracer, makeCaptureTracer(spans)));

    assert.lengthOf(spans, 1);
    const span = spans[0];
    assert.strictEqual(span.name, spanName);

    yield* PubSub.publish(spanPubSub, span);
    assert.strictEqual(yield* PubSub.take(first), span);
    assert.strictEqual(yield* PubSub.take(second), span);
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

      assert.isFalse(yield* PubSub.isShutdown(spanPubSub));

      yield* Scope.close(scope, Exit.void);

      assert.isTrue(yield* PubSub.isShutdown(spanPubSub));
    })
  );
});
