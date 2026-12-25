// services, features, and other libraries
import { Array, Context, Effect, Layer, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { AnyChartArgs, ArcadeStreakDistributionData, GuessDistributionData, TimeToSolveDistributionData } from "@/features/charts/domain/models";
import { cumulativeToDistribution } from "@/features/charts/domain/helpers";
import { dieOnDbFailure } from "@/domain/helpers";
import { PgLive } from "@/lib/pg.server";
import { anyAvgStatQuery } from "@/features/charts/queries/any-avg-stat";
import { anyCounterQuery } from "@/features/charts/queries/any-counter";
import { arcadeStreakDistributionQuery } from "@/features/charts/queries/arcade-streak-distribution";
import { bestRunTrophyCardQuery } from "@/features/charts/queries/best-run-trophy-card";
import { failedWordsFrequencyQuery } from "@/features/charts/queries/failed-words-frequency";
import { guessDistributionQuery } from "@/features/charts/queries/guess-distribution";
import { hardestWordsLeaderboardQuery } from "@/features/charts/queries/hardest-words-leaderboard";
import { openingGuessesFrequencyQuery } from "@/features/charts/queries/opening-guesses-frequency";
import { runDeathReasonFrequencyQuery } from "@/features/charts/queries/run-death-reason-frequency";
import { timeToSolveDistributionQuery } from "@/features/charts/queries/time-to-solve-distribution";

// types
import type { BucketKey } from "@/features/charts/domain/helpers";

// Schema.decodeEffect builds a parser on every call, so build the array decoders once at module scope instead of per request
const decodeGuessDistributionData = Schema.decodeEffect(Schema.Array(GuessDistributionData));
const decodeTimeToSolveDistributionData = Schema.decodeEffect(Schema.Array(TimeToSolveDistributionData));
const decodeArcadeStreakDistributionData = Schema.decodeEffect(Schema.Array(ArcadeStreakDistributionData));

// Escalates a query's typed failures to defects at the service boundary; queries stay plain typed Effects
const escalateQuery =
  <Args extends ReadonlyArray<unknown>, A, E, R>(query: (...args: Args) => Effect.Effect<A, E, R>): ((...args: Args) => Effect.Effect<A, never, R>) =>
  (...args) =>
    dieOnDbFailure(query(...args));

// Every chart query as a typed method returning a defect-free Effect (dieOnDbFailure converts typed errors to defects); the shape is inferred from `make`
export class ChartsDB extends Context.Service<ChartsDB>()("ChartsDB", {
  make: Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;

    // Each query factory builds a `SqlSchema`, so the factories are hoisted and built once per layer instead of once per request
    const guessDistributionQueryFn = guessDistributionQuery(sql);
    const timeToSolveDistributionQueryFn = timeToSolveDistributionQuery(sql);
    const arcadeStreakDistributionQueryFn = arcadeStreakDistributionQuery(sql);
    const openingGuessesFrequencyQueryFn = openingGuessesFrequencyQuery(sql);
    const failedWordsFrequencyQueryFn = failedWordsFrequencyQuery(sql);
    const runDeathReasonFrequencyQueryFn = runDeathReasonFrequencyQuery(sql);
    const anyCounterQueryFn = anyCounterQuery(sql);
    const anyAvgStatQueryFn = anyAvgStatQuery(sql);
    const hardestWordsLeaderboardQueryFn = hardestWordsLeaderboardQuery(sql);
    const bestRunTrophyCardQueryFn = bestRunTrophyCardQuery(sql);

    const makeDistributionGetter = <Row extends { readonly personal: number; readonly global: number }, Data, E>(
      queryFn: (request: AnyChartArgs) => Effect.Effect<ReadonlyArray<Row>, E, never>,
      decodeData: (chartData: ReadonlyArray<Row>) => Effect.Effect<ReadonlyArray<Data>, Schema.SchemaError, never>,
      bucket: { readonly key: BucketKey<Row>; readonly nullBucket: "dropNull" | "keepNull" }
    ) =>
      escalateQuery(
        Effect.fnUntraced(function* (request: AnyChartArgs) {
          const rows = yield* queryFn(request);

          // Re-broadcast the row (so its bucket column survives) with the derived discrete counts and percentages in place of the cumulative ones
          const chartData = cumulativeToDistribution(rows, (row, personal, global, personalPct, globalPct) => ({
            ...row,
            personal,
            global,
            personalPct,
            globalPct,
          }));

          // Decode against the strict schema, as recommended for final domain mapping
          return yield* decodeData(bucket.nullBucket === "dropNull" ? Array.filter(chartData, (row) => row[bucket.key] !== null) : chartData);
        })
      );

    const getGuessDistribution = makeDistributionGetter(guessDistributionQueryFn, decodeGuessDistributionData, { key: "turn", nullBucket: "dropNull" });
    const getTimeToSolveDistribution = makeDistributionGetter(timeToSolveDistributionQueryFn, decodeTimeToSolveDistributionData, {
      key: "maxSeconds",
      nullBucket: "keepNull",
    });
    const getArcadeStreakDistribution = makeDistributionGetter(arcadeStreakDistributionQueryFn, decodeArcadeStreakDistributionData, {
      key: "streak",
      nullBucket: "keepNull",
    });

    return {
      getGuessDistribution,
      getTimeToSolveDistribution,
      getArcadeStreakDistribution,
      getOpeningGuessesFrequency: escalateQuery(openingGuessesFrequencyQueryFn),
      getFailedWordsFrequency: escalateQuery(failedWordsFrequencyQueryFn),
      getRunDeathReasonFrequency: escalateQuery(runDeathReasonFrequencyQueryFn),
      getAnyCounter: escalateQuery(anyCounterQueryFn),
      getAnyAvgStat: escalateQuery(anyAvgStatQueryFn),
      getHardestWordsLeaderboard: escalateQuery(hardestWordsLeaderboardQueryFn),
      getBestRunTrophyCard: escalateQuery(bestRunTrophyCardQueryFn),
    } as const;
  }),
}) {
  // Production: `make` with the Worker Postgres client wired in
  static readonly layer = Layer.effect(this, this.make).pipe(Layer.provide(PgLive));

  // Same `make` with the SQL client left open, so a test that forgets a fake fails to compile
  static readonly layerWithoutDependencies = Layer.effect(this, this.make);
}
