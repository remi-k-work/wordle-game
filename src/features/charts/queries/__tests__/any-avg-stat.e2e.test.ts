import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { PgContainer } from "./_pg-container";
import { EN_SESSION, SESSION_A, SESSION_B, seedRunTables, type RunSummaryRow, type RunWordEventRow } from "./_pg-fixtures";
import { AnyAvgStatArgs } from "@/features/charts/domain/models";
import { anyAvgStatQuery } from "@/features/charts/queries/any-avg-stat";

const RUN_A1 = "11111111-aaaa-aaaa-aaaa-111111111111";
const RUN_A2 = "22222222-aaaa-aaaa-aaaa-222222222222";
const RUN_B1 = "33333333-aaaa-aaaa-aaaa-333333333333";
const EN_RUN = "44444444-aaaa-aaaa-aaaa-444444444444";

const ARS_ROWS: RunSummaryRow[] = [
  { runId: RUN_A1, sessionId: SESSION_A, language: "Pl", deathReason: "Guesses", failedOnWord: "KARDA", finalScore: 120, finalStreak: 3, durationSeconds: 240 },
  { runId: RUN_A2, sessionId: SESSION_A, language: "Pl", deathReason: "Forfeit", failedOnWord: "N/A", finalScore: 0, finalStreak: 0, durationSeconds: 60 },
  { runId: RUN_B1, sessionId: SESSION_B, language: "Pl", deathReason: "Guesses", failedOnWord: "ASTRA", finalScore: 80, finalStreak: 1, durationSeconds: 180 },
  { runId: EN_RUN, sessionId: EN_SESSION, language: "En", deathReason: "Guesses", failedOnWord: "BLIMP", finalScore: 50, finalStreak: 2, durationSeconds: 90 },
];

const RWE_ROWS: RunWordEventRow[] = [
  { runId: RUN_A1, language: "Pl", theSecretWord: "KARDA", guessedTurn: 3, timeSeconds: 60 },
  { runId: RUN_A1, language: "Pl", theSecretWord: "KARDA", guessedTurn: 5, timeSeconds: 120 },
  { runId: RUN_A2, language: "Pl", theSecretWord: "ASTRA", guessedTurn: 1, timeSeconds: 30 },
  { runId: RUN_B1, language: "Pl", theSecretWord: "ASTRA", guessedTurn: 2, timeSeconds: 90 },
  { runId: EN_RUN, language: "En", theSecretWord: "BLIMP", guessedTurn: 6, timeSeconds: 200 },
];

const seedFixture = seedRunTables(ARS_ROWS, RWE_ROWS);

type AnyAvgStatStatColumn = AnyAvgStatArgs["statColumn"];
type AnyAvgStatStatTable = AnyAvgStatArgs["statTable"];

const makeRequest = (sessionId: string, statColumn: AnyAvgStatStatColumn, statTable: AnyAvgStatStatTable): AnyAvgStatArgs =>
  Schema.decodeSync(AnyAvgStatArgs)({
    sessionId,
    solutionsLanguage: "Pl",
    statColumn,
    statTable,
  });

const TestLayer = PgContainer.ClientLive;

describe("any-avg-stat e2e", () => {
  it.layer(TestLayer, { timeout: "120 seconds" })("A1 column qualification + A8 scalar subquery + B5 findOne", (it) => {
    it.effect("runWordEvent branch: joins rwe through ars.session_id and aggregates guessedTurn across Pl sessions", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* seedFixture;

        const result = yield* anyAvgStatQuery(sql)(makeRequest(SESSION_A, "guessedTurn", "runWordEvent"));

        assert.strictEqual(result.personal, 3);
        assert.strictEqual(result.global, 3);
      })
    );

    it.effect("arcadeRunSummary branch: averages final_score without a join", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* seedFixture;

        const result = yield* anyAvgStatQuery(sql)(makeRequest(SESSION_A, "finalScore", "arcadeRunSummary"));

        assert.strictEqual(result.personal, 60);
        assert.strictEqual(result.global, 67);
      })
    );

    it.effect("findOne succeeds with the COALESCE-materialised scalar row when the session is unmatched", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* seedFixture;

        const request = yield* Schema.decodeEffect(AnyAvgStatArgs)({
          sessionId: "00000000-0000-0000-0000-000000000000",
          solutionsLanguage: "En",
          statColumn: "finalScore",
          statTable: "arcadeRunSummary",
        });
        const result = yield* anyAvgStatQuery(sql)(request);

        assert.strictEqual(result.personal, 0);
        assert.strictEqual(result.global, 50);
      })
    );
  });
});
