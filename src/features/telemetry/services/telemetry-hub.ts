// services, features, and other libraries
import { Context, Effect, Layer, PubSub } from "effect";

// types
import type { Tracer } from "effect";

// TelemetryHub is the central rendezvous point for all telemetry data (bridge between the OpenTelemetry (push) and the Effect Stream Worker (pull)); the shape is inferred from `make`
export class TelemetryHub extends Context.Service<TelemetryHub>()("TelemetryHub", {
  make: Effect.gen(function* () {
    // acquireRelease ties the PubSub's shutdown to the layer's scope: the service is disposed together with the runtime that built it
    const spanPubSub = yield* Effect.acquireRelease(PubSub.unbounded<Tracer.Span>(), (pubsub) => PubSub.shutdown(pubsub));

    return { spanPubSub } as const;
  }),
}) {
  // Production: `make` as-is — its construction has no dependencies to provide
  static readonly layer = Layer.effect(this, this.make);

  // Test-only: an unbounded PubSub with the same fan-out but no scope-bound shutdown
  static readonly layerTest = Layer.effect(TelemetryHub, PubSub.unbounded<Tracer.Span>().pipe(Effect.map((spanPubSub) => TelemetryHub.of({ spanPubSub }))));
}
