import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { PgContainer } from "./_pg-container";
import {
  EN_INSTANCE,
  EN_SESSION,
  INSTANCE_A1,
  INSTANCE_A2,
  INSTANCE_B1,
  SESSION_A,
  SESSION_B,
  UNKNOWN_SESSION,
  seedGlobalPulse,
  type GlobalPulseRow,
} from "./_pg-fixtures";
import { AnyCounterArgs } from "@/features/charts/domain/models";
import { anyCounterQuery } from "@/features/charts/queries/any-counter";

const FIXTURE_ROWS: ReadonlyArray<GlobalPulseRow> = [
  {
    sessionId: SESSION_A,
    instanceId: INSTANCE_A1,
    language: "Pl",
    metric: "validGuesses",
    payload: '{"count":14,"incremental":true}',
  },
  {
    sessionId: SESSION_A,
    instanceId: INSTANCE_A2,
    language: "Pl",
    metric: "validGuesses",
    payload: '{"count":35,"incremental":true}',
  },
  {
    sessionId: SESSION_B,
    instanceId: INSTANCE_B1,
    language: "Pl",
    metric: "validGuesses",
    payload: '{"count":3,"incremental":true}',
  },
  {
    sessionId: EN_SESSION,
    instanceId: EN_INSTANCE,
    language: "En",
    metric: "validGuesses",
    payload: '{"count":5,"incremental":true}',
  },
];

const seedFixture = seedGlobalPulse(FIXTURE_ROWS);

const makeRequest = (sessionId: string): AnyCounterArgs =>
  Schema.decodeSync(AnyCounterArgs)({ sessionId, solutionsLanguage: "Pl", counterName: "validGuesses" });

const TestLayer = PgContainer.ClientLive;

describe("any-counter e2e", () => {
  it.layer(TestLayer, { timeout: "120 seconds" })("A7 ::bigint cast + A8 scalar subquery + B5 findOne", (it) => {
    it.effect("sums personal and global counts across Pl sessions and excludes En", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* seedFixture;

        const result = yield* anyCounterQuery(sql)(makeRequest(SESSION_A));

        assert.strictEqual(result.personal, 49);
        assert.strictEqual(result.global, 52);
      })
    );

    it.effect("returns 0 personal when the session matches no rows (global still aggregates matched rows)", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* seedFixture;

        const result = yield* anyCounterQuery(sql)(makeRequest(UNKNOWN_SESSION));

        assert.strictEqual(result.personal, 0);
        assert.strictEqual(result.global, 52);
      })
    );

    it.effect("findOne succeeds with the COALESCE-materialised scalar row when the session is unmatched", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* seedFixture;

        const request = yield* Schema.decodeEffect(AnyCounterArgs)({
          sessionId: "00000000-0000-0000-0000-000000000000",
          solutionsLanguage: "En",
          counterName: "validGuesses",
        });
        const result = yield* anyCounterQuery(sql)(request);

        assert.strictEqual(result.personal, 0);
        assert.strictEqual(result.global, 5);
      })
    );
  });
});
