// services, features, and other libraries
import { Cause, Duration, Effect, Layer, Metric, Schedule, Stream } from "effect";
import { TelemetryHub } from "./telemetry-hub";
import { TelemetryIngest } from "./telemetry-ingest";
import { isRealFailure } from "@/domain/helpers";

// TelemetryWorkerLayer is a background service that consumes telemetry data from the Hub
export const TelemetryWorkerLayer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { spanPubSub } = yield* TelemetryHub;
    const { ingestSpans, ingestMetrics } = yield* TelemetryIngest;

    // Stream 1: Spans — batch up to 50 spans or wait a maximum of 5 seconds
    const spanProcessor = Stream.fromPubSub(spanPubSub).pipe(
      Stream.groupedWithin(50, Duration.seconds(5)),
      Stream.runForEach((spanBatch) => ingestSpans(spanBatch))
    );

    // Stream 2: Metrics (Native Snapshot Loop via Stream)
    // We bypass the OTel bridge and talk directly to the Effect runtime for 100% accuracy
    // Declarative Stream alignment with spanProcessor: poll every 10s, dedup via `Stream.changes` (Equal.equals), no Ref
    const metricProcessor = Stream.fromEffectSchedule(Metric.snapshot, Schedule.spaced(Duration.seconds(10))).pipe(
      Stream.changes,
      Stream.runForEach((snapshots) => ingestMetrics(snapshots))
    );

    // Run both processors in the background (Detach from parent scope). The
    // fibers are supervised with tapCauseIf so a stream-level defect (which the
    // per-item catchCauseIf guards cannot catch) is logged instead of dying
    // silently inside the scope, while a clean shutdown interrupt stays quiet
    yield* Effect.forkScoped(
      Effect.tapCauseIf(spanProcessor, isRealFailure, (cause) => Effect.logError("[TelemetryWorker] Span processor failed:", Cause.pretty(cause)))
    );
    yield* Effect.forkScoped(
      Effect.tapCauseIf(metricProcessor, isRealFailure, (cause) => Effect.logError("[TelemetryWorker] Metric processor failed:", Cause.pretty(cause)))
    );

    yield* Effect.log("[TelemetryWorker] Background telemetry processors started.");

    yield* Effect.addFinalizer(() => Effect.log("[TelemetryWorker] Background telemetry processors stopped."));
  })
);
