import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit, Layer, Metric, Tracer } from "effect";
import { SecureRandom, make as makeSecureRandom } from "effect/crypto/SecureRandom";
import { TelemetryIngest } from "@/features/telemetry/services/telemetry-ingest";
import { RpcTelemetryClient } from "@/features/telemetry/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { SPAN_LOG_RUN_COMPLETED, SPAN_LOG_WORD_WON } from "@/features/telemetry/domain/constants";
import type { RpcClientFake } from "@/domain/__tests__/rpc-client-fake";

const SESSION_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const RUN_ID = "550e8400-e29b-41d4-a716-446655440000";
const WORKER_INSTANCE_ID = "00000000-0000-4000-8000-000000000000";

const runWordEventAttributes = {
  runId: RUN_ID,
  solutionsLanguage: "En",
  theSecretWord: "APPLE",
  guessedTurn: 2,
  timeSeconds: 42,
};

const runSummaryAttributes = {
  runId: RUN_ID,
  sessionId: SESSION_ID,
  solutionsLanguage: "En",
  deathReason: "Guesses",
  failedOnWord: "APPLE",
  finalScore: 1234,
  finalStreak: 3,
  durationSeconds: 90,
};

type TelemetryRpcFake = RpcClientFake<typeof RpcTelemetryClient>;
type AddRunWordEventPayload = Parameters<NonNullable<TelemetryRpcFake["addRunWordEvent"]>>[0];
type AddArcadeRunSummaryPayload = Parameters<NonNullable<TelemetryRpcFake["addArcadeRunSummary"]>>[0];
type AddGlobalPulsePayload = Parameters<NonNullable<TelemetryRpcFake["addGlobalPulse"]>>[0];

type TelemetryRpcOverrides = {
  addRunWordEvent?: (event: AddRunWordEventPayload) => Effect.Effect<void>;
  addArcadeRunSummary?: (summary: AddArcadeRunSummaryPayload) => Effect.Effect<void>;
  addGlobalPulse?: (pulses: AddGlobalPulsePayload) => Effect.Effect<void>;
};

const makeFakeRandom = () => makeSecureRandom((size) => new Uint8Array(size));

const makeTelemetryLayer = (overrides: TelemetryRpcOverrides = {}) => {
  const runWordEvents: Array<AddRunWordEventPayload> = [];
  const arcadeRunSummaries: Array<AddArcadeRunSummaryPayload> = [];
  const globalPulses: Array<AddGlobalPulsePayload> = [];

  const layer = TelemetryIngest.layerWithoutDependencies.pipe(
    Layer.provide(
      layerFake(RpcTelemetryClient, {
        addRunWordEvent: overrides.addRunWordEvent ?? ((event) => Effect.sync(() => void runWordEvents.push(event))),
        addArcadeRunSummary: overrides.addArcadeRunSummary ?? ((summary) => Effect.sync(() => void arcadeRunSummaries.push(summary))),
        addGlobalPulse: overrides.addGlobalPulse ?? ((pulses) => Effect.sync(() => void globalPulses.push(pulses))),
      })
    ),
    Layer.provide(Layer.succeed(SecureRandom, makeFakeRandom()))
  );

  return { layer, runWordEvents, arcadeRunSummaries, globalPulses };
};

const captureSpan = (name: string, attributes?: Record<string, unknown>) =>
  Effect.gen(function* () {
    const spans: Array<Tracer.Span> = [];
    const tracer = Tracer.make({
      span: (options) => {
        const span = new Tracer.NativeSpan(options);
        spans.push(span);
        return span;
      },
    });

    yield* Effect.annotateCurrentSpan(attributes ?? {}).pipe(Effect.withSpan(name), Effect.provideService(Tracer.Tracer, tracer));

    const span = spans[0];
    assert.isDefined(span);
    return span!;
  });

const captureMetricSnapshots = (attributes?: Record<string, string>) =>
  Effect.gen(function* () {
    const counter = Metric.counter("testCounter", { incremental: true });
    yield* Metric.update(attributes === undefined ? counter : Metric.withAttributes(counter, attributes), 1);
    return yield* Metric.snapshot;
  }).pipe(Effect.provideService(Metric.MetricRegistry, new Map()));

describe("TelemetryIngest", () => {
  it.effect("forwards decoded span events and ignores unrelated span names", () => {
    const { layer, runWordEvents, arcadeRunSummaries } = makeTelemetryLayer();
    return Effect.gen(function* () {
      const wordWon = yield* captureSpan(SPAN_LOG_WORD_WON, runWordEventAttributes);
      const runCompleted = yield* captureSpan(SPAN_LOG_RUN_COMPLETED, runSummaryAttributes);
      const unrelated = yield* captureSpan("unrelatedSpan", runWordEventAttributes);

      const { ingestSpans } = yield* TelemetryIngest;
      yield* ingestSpans([wordWon, runCompleted, unrelated]);

      assert.lengthOf(runWordEvents, 1);
      assert.strictEqual(runWordEvents[0].runId, RUN_ID);
      assert.strictEqual(runWordEvents[0].theSecretWord, "APPLE");
      assert.strictEqual(runWordEvents[0].guessedTurn, 2);
      assert.lengthOf(arcadeRunSummaries, 1);
      assert.strictEqual(arcadeRunSummaries[0].finalScore, 1234);
      assert.strictEqual(arcadeRunSummaries[0].deathReason, "Guesses");
    }).pipe(Effect.provide(layer));
  });

  it.effect("drops a malformed span and still forwards the valid spans in the batch", () => {
    const { layer, runWordEvents } = makeTelemetryLayer();
    return Effect.gen(function* () {
      const valid = yield* captureSpan(SPAN_LOG_WORD_WON, runWordEventAttributes);
      const malformed = yield* captureSpan(SPAN_LOG_WORD_WON, { runId: "not-a-uuid" });

      const { ingestSpans } = yield* TelemetryIngest;
      yield* ingestSpans([malformed, valid]);

      assert.lengthOf(runWordEvents, 1);
      assert.strictEqual(runWordEvents[0].theSecretWord, "APPLE");
    }).pipe(Effect.provide(layer));
  });

  it.effect("swallows a failed span RPC instead of failing the batch", () => {
    const { layer } = makeTelemetryLayer({
      addRunWordEvent: () => Effect.die("RPC unavailable"),
    });
    return Effect.gen(function* () {
      const span = yield* captureSpan(SPAN_LOG_WORD_WON, runWordEventAttributes);

      const { ingestSpans } = yield* TelemetryIngest;
      const exit = yield* Effect.exit(ingestSpans([span]));

      assert.isTrue(Exit.isSuccess(exit));
    }).pipe(Effect.provide(layer));
  });

  it.effect("forwards decoded metric snapshots stamped with the worker instance id", () => {
    const { layer, globalPulses } = makeTelemetryLayer();
    return Effect.gen(function* () {
      const snapshots = yield* captureMetricSnapshots({ sessionId: SESSION_ID, solutionsLanguage: "En" });

      const { ingestMetrics } = yield* TelemetryIngest;
      yield* ingestMetrics(snapshots);

      assert.lengthOf(globalPulses, 1);
      assert.lengthOf(globalPulses[0], 1);
      const [pulse] = globalPulses[0];
      assert.strictEqual(pulse.sessionId, SESSION_ID);
      assert.strictEqual(pulse.instanceId, WORKER_INSTANCE_ID);
      assert.strictEqual(pulse.solutionsLanguage, "En");
      assert.strictEqual(pulse.metricName, "testCounter");
      assert.deepStrictEqual(JSON.parse(String(pulse.metricPayload)), { count: 1, incremental: true });
    }).pipe(Effect.provide(layer));
  });

  it.effect("drops a metric snapshot without session attributes instead of failing the pulse", () => {
    const { layer, globalPulses } = makeTelemetryLayer();
    return Effect.gen(function* () {
      const snapshots = yield* captureMetricSnapshots();

      const { ingestMetrics } = yield* TelemetryIngest;
      yield* ingestMetrics(snapshots);

      assert.lengthOf(globalPulses, 0);
    }).pipe(Effect.provide(layer));
  });
});
