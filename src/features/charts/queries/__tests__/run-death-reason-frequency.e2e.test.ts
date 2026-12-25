import { assert, describe, it } from "@effect/vitest";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { PgContainer } from "./_pg-container";
import { EN_INSTANCE, EN_SESSION, INSTANCE_A1, INSTANCE_B1, SESSION_A, SESSION_B, seedGlobalPulse, type GlobalPulseRow } from "./_pg-fixtures";
import { AnyChartArgs } from "@/features/charts/domain/models";
import { runDeathReasonFrequencyQuery } from "@/features/charts/queries/run-death-reason-frequency";

// SESSION_A has both reasons, SESSION_B only "Guesses", and the En row exists purely to
// prove the language filter. The counts are deliberately chosen so an activity-ordered
// read would list "Guesses" first (higher personal and global) while this chart must
// list "Forfeit" first alphabetically
const FIXTURE_ROWS: ReadonlyArray<GlobalPulseRow> = [
  {
    sessionId: SESSION_A,
    instanceId: INSTANCE_A1,
    language: "Pl",
    metric: "runDeathReason",
    payload: '{"occurrences":{"Forfeit":2,"Guesses":3}}',
  },
  {
    sessionId: SESSION_B,
    instanceId: INSTANCE_B1,
    language: "Pl",
    metric: "runDeathReason",
    payload: '{"occurrences":{"Guesses":1}}',
  },
  {
    sessionId: EN_SESSION,
    instanceId: EN_INSTANCE,
    language: "En",
    metric: "runDeathReason",
    payload: '{"occurrences":{"Forfeit":9,"Guesses":9}}',
  },
];

const seedFixture = seedGlobalPulse(FIXTURE_ROWS);
const makeRequest = (sessionId: string): AnyChartArgs => Schema.decodeSync(AnyChartArgs)({ sessionId, solutionsLanguage: "Pl" });
const TestLayer = PgContainer.ClientLive;

describe("run-death-reason frequency e2e", () => {
  it.layer(TestLayer, { timeout: "120 seconds" })("B1 makeWordFrequencyQuery (alphabetical)", (it) => {
    it.effect("orders by reason alphabetically, not by activity, and excludes En", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* seedFixture;

        const rows = yield* runDeathReasonFrequencyQuery(sql)(makeRequest(SESSION_A));

        assert.deepEqual(
          rows.map((r) => ({ reason: r.reason, personal: r.personal, global: r.global })),
          [
            { reason: "Forfeit", personal: 2, global: 2 },
            { reason: "Guesses", personal: 3, global: 4 },
          ]
        );
      })
    );

    it.effect("surfaces a reason this session never recorded with personal=0, still globally counted", () =>
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient;
        yield* seedFixture;

        // The `global` sum is deliberately session-independent, so a reason only other
        // sessions recorded still appears here — with a personal count of zero
        const rows = yield* runDeathReasonFrequencyQuery(sql)(makeRequest(SESSION_B));

        assert.deepEqual(
          rows.map((r) => ({ reason: r.reason, personal: r.personal, global: r.global })),
          [
            { reason: "Forfeit", personal: 0, global: 2 },
            { reason: "Guesses", personal: 1, global: 4 },
          ]
        );
      })
    );
  });
});
