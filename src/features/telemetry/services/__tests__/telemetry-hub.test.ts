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

    const spans: Array<Tracer.Span> = [];
    yield* Effect.succeed("ok").pipe(Effect.withSpan(spanName), Effect.provideService(Tracer.Tracer, makeCaptureTracer(spans)));

    assert.lengthOf(spans, 1);
    const span = spans[0];
    assert.strictEqual(span.name, spanName);

    yield* PubSub.publish(spanPubSub, span);
    assert.strictEqual(yield* PubSub.take(first), span);
    assert.strictEqual(yield* PubSub.take(second), span);
  });

describe("TelemetryHub.layer", () => {
  it.effect("fans a published span out to every subscriber on the real construction", () =>
    fansOutPublishedSpan("telemetry-hub-live-span").pipe(Effect.provide(TelemetryHub.layer))
  );

  it.effect("shuts the PubSub down when the layer's scope closes", () =>
    Effect.gen(function* () {
      const scope = yield* Scope.make();
      yield* Effect.addFinalizer(() => Scope.close(scope, Exit.void));

      const context = yield* Layer.build(TelemetryHub.layer).pipe(Scope.provide(scope));
      const { spanPubSub } = Context.get(context, TelemetryHub);

      assert.isFalse(yield* PubSub.isShutdown(spanPubSub));

      yield* Scope.close(scope, Exit.void);

      assert.isTrue(yield* PubSub.isShutdown(spanPubSub));
    })
  );
});
