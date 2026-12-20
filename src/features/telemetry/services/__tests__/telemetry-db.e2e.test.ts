// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { SqlClient } from "effect/sql";
import { TelemetryDB } from "@/features/telemetry/services/telemetry-db";
import { AddArcadeRunSummary, AddGlobalPulse, AddRunWordEvent } from "@/features/telemetry/domain/models";
import { PgContainer, runDdlStatements } from "@/features/charts/queries/__tests__/_pg-container";
import { GLOBAL_PULSE_DDL, RUN_SUMMARY_DDL } from "@/features/charts/queries/__tests__/_pg-fixtures";

const SESSION_ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const RUN_ID = "550e8400-e29b-41d4-a716-446655440000";

const pulse = new AddGlobalPulse({
  sessionId: SESSION_ID,
  instanceId: RUN_ID,
  solutionsLanguage: "En",
  metricName: "runStarted",
  // The worker encodes the payload as a JSON string before it reaches the pg client
  metricPayload: '{"count":7}',
});

const arcadeRunSummary = new AddArcadeRunSummary({
  runId: RUN_ID,
  sessionId: SESSION_ID,
  solutionsLanguage: "En",
  deathReason: "Guesses",
  failedOnWord: "APPLE",
  finalScore: 1234,
  finalStreak: 3,
  durationSeconds: 90,
});

const runWordEvent = new AddRunWordEvent({
  runId: RUN_ID,
  solutionsLanguage: "En",
  theSecretWord: "APPLE",
  guessedTurn: 3,
  timeSeconds: 42,
});

// The same service graph the production RPC handler builds (TelemetryDB over
// SqlClient), only with the driver swapped for the test container. Provisioning
// through `layerWithoutDependencies` runs the real `make` end to end
const TelemetryDBLive = TelemetryDB.layerWithoutDependencies.pipe(Layer.provideMerge(PgContainer.ClientLive));

describe("telemetry-db e2e", () => {
  it.layer(TelemetryDBLive, { timeout: "120 seconds" })("TelemetryDB.layerWithoutDependencies", (it) => {
    it.effect("writes each telemetry record into its table", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* runDdlStatements(GLOBAL_PULSE_DDL);
        yield* runDdlStatements(RUN_SUMMARY_DDL);

        const db = yield* TelemetryDB;
        yield* db.addGlobalPulse([pulse]);
        yield* db.addArcadeRunSummary(arcadeRunSummary);
        yield* db.addRunWordEvent(runWordEvent);

        const pulses = yield* sql`SELECT session_id, instance_id, solutions_language, metric_name, metric_payload FROM global_pulse`;
        assert.deepStrictEqual(pulses, [
          {
            sessionId: SESSION_ID,
            instanceId: RUN_ID,
            solutionsLanguage: "En",
            metricName: "runStarted",
            metricPayload: { count: 7 },
          },
        ]);

        const summaries =
          yield* sql`SELECT run_id, session_id, solutions_language, death_reason, failed_on_word, final_score, final_streak, duration_seconds FROM arcade_run_summary`;
        assert.deepStrictEqual(summaries, [
          {
            runId: RUN_ID,
            sessionId: SESSION_ID,
            solutionsLanguage: "En",
            deathReason: "Guesses",
            failedOnWord: "APPLE",
            finalScore: 1234,
            finalStreak: 3,
            durationSeconds: 90,
          },
        ]);

        const events = yield* sql`SELECT run_id, solutions_language, the_secret_word, guessed_turn, time_seconds FROM run_word_event`;
        assert.deepStrictEqual(events, [
          {
            runId: RUN_ID,
            solutionsLanguage: "En",
            theSecretWord: "APPLE",
            guessedTurn: 3,
            timeSeconds: 42,
          },
        ]);
      })
    );
  });
});
