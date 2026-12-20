// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";
import { HighScoreDB } from "@/features/high-score/services/high-score-db";
import { AddNewHighScore } from "@/features/high-score/machines/high-score/models";
import { PgContainer, runDdlStatements } from "@/features/charts/queries/__tests__/_pg-container";

// types
import type { SolutionsLanguage } from "@/features/game/domain/models";

// Mirrors the `high_score` DDL in seed/migrations/001_init_high_score.ts
const HIGH_SCORE_DDL = `
DROP TABLE IF EXISTS high_score;
CREATE TABLE high_score (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  player_name CHAR(3) NOT NULL UNIQUE
    CONSTRAINT high_score_player_name_check
    CHECK (player_name ~ '^[A-Z]{3}$'),
  score INT NOT NULL
    CONSTRAINT high_score_score_check
    CHECK (score >= 0),
  streak INT NOT NULL
    CONSTRAINT high_score_streak_check
    CHECK (streak >= 0),
  solutions_lang VARCHAR(2) NOT NULL
    CONSTRAINT high_score_solutions_lang_check
    CHECK (solutions_lang IN ('En', 'Pl')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

interface SeedEntry {
  readonly playerName: string;
  readonly score: number;
  readonly streak: number;
  readonly solutionsLang: SolutionsLanguage;
}

const seedEntries = Effect.fnUntraced(function* (rows: ReadonlyArray<SeedEntry>) {
  const sql = yield* SqlClient.SqlClient;
  yield* runDdlStatements(HIGH_SCORE_DDL);
  yield* Effect.forEach(
    rows,
    (row) => sql`
      INSERT INTO high_score (player_name, score, streak, solutions_lang)
      VALUES (${row.playerName}, ${row.score}, ${row.streak}, ${row.solutionsLang})
    `,
    { discard: true }
  );
});

const fullEnBoard: ReadonlyArray<SeedEntry> = [
  { playerName: "AAA", score: 100, streak: 0, solutionsLang: "En" },
  { playerName: "AAB", score: 99, streak: 0, solutionsLang: "En" },
  { playerName: "AAC", score: 98, streak: 0, solutionsLang: "En" },
  { playerName: "AAD", score: 97, streak: 0, solutionsLang: "En" },
  { playerName: "AAE", score: 96, streak: 0, solutionsLang: "En" },
  { playerName: "AAF", score: 95, streak: 0, solutionsLang: "En" },
  { playerName: "AAG", score: 94, streak: 0, solutionsLang: "En" },
  { playerName: "AAH", score: 93, streak: 0, solutionsLang: "En" },
  { playerName: "AAI", score: 92, streak: 0, solutionsLang: "En" },
  { playerName: "AAJ", score: 91, streak: 0, solutionsLang: "En" },
];

// The production service graph (HighScoreDB over SqlClient) with the test container as the SQL driver
const HighScoreDBLive = HighScoreDB.layerWithoutDependencies.pipe(Layer.provideMerge(PgContainer.ClientLive));

describe("high-score-db e2e", () => {
  it.layer(HighScoreDBLive, { timeout: "120 seconds" })("HighScoreDB.layerWithoutDependencies", (it) => {
    it.effect("returns a language's top ten ordered by score, then streak", () =>
      Effect.gen(function* () {
        yield* seedEntries([
          { playerName: "AAA", score: 100, streak: 1, solutionsLang: "En" },
          { playerName: "AAB", score: 200, streak: 2, solutionsLang: "En" },
          { playerName: "AAC", score: 200, streak: 5, solutionsLang: "En" },
          { playerName: "AAD", score: 150, streak: 9, solutionsLang: "En" },
          { playerName: "AAE", score: 50, streak: 0, solutionsLang: "En" },
          { playerName: "AAF", score: 120, streak: 0, solutionsLang: "En" },
          { playerName: "AAG", score: 130, streak: 0, solutionsLang: "En" },
          { playerName: "AAH", score: 140, streak: 0, solutionsLang: "En" },
          { playerName: "AAI", score: 110, streak: 0, solutionsLang: "En" },
          { playerName: "AAJ", score: 90, streak: 0, solutionsLang: "En" },
          { playerName: "AAK", score: 80, streak: 0, solutionsLang: "En" },
          { playerName: "AAL", score: 60, streak: 0, solutionsLang: "En" },
          { playerName: "AAM", score: 999, streak: 0, solutionsLang: "Pl" },
          { playerName: "AAN", score: 998, streak: 0, solutionsLang: "Pl" },
        ]);

        const db = yield* HighScoreDB;
        const top10 = yield* db.top10HighScores("En");

        assert.deepStrictEqual(
          top10.map((entry) => entry.id),
          [3, 2, 4, 8, 7, 6, 9, 1, 10, 11]
        );
        assert.containsSubset(top10[0], { playerName: "AAC", score: 200, streak: 5, solutionsLang: "En" });
      })
    );

    it.effect("inserts a qualifying submission on a full board and returns its id", () =>
      Effect.gen(function* () {
        yield* seedEntries(fullEnBoard);
        const sql = yield* SqlClient.SqlClient;
        const db = yield* HighScoreDB;

        const id = yield* db.addNewHighScore(new AddNewHighScore({ playerName: "ZZZ", score: 95, streak: 0, solutionsLang: "En" }));

        assert.deepStrictEqual(id, Option.some(11));
        const rows = yield* sql`SELECT player_name, score, streak, solutions_lang FROM high_score WHERE player_name = 'ZZZ'`;
        assert.deepStrictEqual(rows, [{ playerName: "ZZZ", score: 95, streak: 0, solutionsLang: "En" }]);
      })
    );

    it.effect("returns none and writes nothing when a full board does not yield", () =>
      Effect.gen(function* () {
        yield* seedEntries(fullEnBoard);
        const sql = yield* SqlClient.SqlClient;
        const db = yield* HighScoreDB;

        const id = yield* db.addNewHighScore(new AddNewHighScore({ playerName: "ZZZ", score: 91, streak: 0, solutionsLang: "En" }));

        assert.deepStrictEqual(id, Option.none());
        const rows = yield* sql`SELECT id FROM high_score`;
        assert.lengthOf(rows, 10);
      })
    );
  });
});
