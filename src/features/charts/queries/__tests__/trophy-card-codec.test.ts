import { DateTime, Effect, Option, Schema } from "effect";
import * as SchemaBinary from "effect/encoding/SchemaBinary";
import { assert, describe, it } from "@effect/vitest";
import { AddArcadeRunSummary } from "@/features/telemetry/domain/models";
import { BestRunTrophyCardData } from "@/features/charts/domain/models";

const trophyValue = () =>
  BestRunTrophyCardData.make({
    deathReason: "Guesses",
    failedOnWord: "CRANE",
    finalScore: 120,
    finalStreak: 3,
    durationSeconds: 45,
    createdAt: DateTime.makeUnsafe("2025-09-01T12:00:00Z"),
  });

const sentinelValue = () => {
  const base = trophyValue();
  return BestRunTrophyCardData.make({
    deathReason: "Forfeit",
    failedOnWord: "N/A",
    finalScore: base.finalScore,
    finalStreak: base.finalStreak,
    durationSeconds: base.durationSeconds,
    createdAt: base.createdAt,
  });
};

const roundTrip = <A>(codec: Schema.Codec<A, Uint8Array<ArrayBuffer>, never, never>, value: A) =>
  Schema.encodeEffect(codec)(value).pipe(Effect.flatMap((encoded) => Schema.decodeEffect(codec)(encoded)));

const trophyOption = Schema.Option(BestRunTrophyCardData);

describe("trophy card RPC wire schemas", () => {
  it.effect("SchemaBinary round-trips a BestRunTrophyCardData run", () =>
    Effect.gen(function* () {
      const value = trophyValue();
      assert.deepEqual(yield* roundTrip(SchemaBinary.toCodec(BestRunTrophyCardData), value), value);
    })
  );

  it.effect('SchemaBinary round-trips the forfeit sentinel row (failedOnWord = "N/A")', () =>
    Effect.gen(function* () {
      const value = sentinelValue();
      assert.deepEqual(yield* roundTrip(SchemaBinary.toCodec(BestRunTrophyCardData), value), value);
    })
  );

  it.effect("SchemaBinary round-trips the empty Option the RPC returns for an empty leaderboard", () =>
    Effect.gen(function* () {
      assert.deepEqual(yield* roundTrip(SchemaBinary.toCodec(trophyOption), Option.none()), Option.none());
    })
  );

  it.effect("SchemaBinary round-trips the populated Option the RPC returns for a best run", () =>
    Effect.gen(function* () {
      const value = Option.some(trophyValue());
      assert.deepEqual(yield* roundTrip(SchemaBinary.toCodec(trophyOption), value), value);
    })
  );

  it.effect("SchemaBinary compiles the addArcadeRunSummary payload schema", () =>
    Effect.gen(function* () {
      const run = AddArcadeRunSummary.make({
        runId: "123e4567-e89b-12d3-a456-426614174000",
        sessionId: "123e4567-e89b-12d3-a456-426614174001",
        solutionsLanguage: "En",
        deathReason: "Guesses",
        failedOnWord: "N/A",
        finalScore: 0,
        finalStreak: 0,
        durationSeconds: 10,
      });
      assert.deepEqual(yield* roundTrip(SchemaBinary.toCodec(AddArcadeRunSummary), run), run);
    })
  );
});
