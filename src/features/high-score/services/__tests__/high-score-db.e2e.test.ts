// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { SqlClient } from "effect/sql";
import { HighScoreDB } from "@/features/high-score/services/high-score-db";
import { AddNewHighScore } from "@/features/high-score/machines/high-score/models";
import { PgContainer, runDdlStatements } from "@/features/charts/queries/__tests__/_pg-container";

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

const ENTRY_COLUMNS = ["AAA", "AAB", "AAC", "AAD", "AAE", "AAF", "AAG", "AAH", "AAI", "AAJ", "AAK", "AAL", "AAM", "AAN"];

const seedEntries = (rows: ReadonlyArray<{ readonly score: number; readonly streak: number; readonly solutionsLang: "En" | "Pl" }>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* runDdlStatements(HIGH_SCORE_DDL);
    yield* Effect.forEach(
      rows,
      (row, index) => sql`
        INSERT INTO high_score (player_name, score, streak, solutions_lang)
        VALUES (${ENTRY_COLUMNS[index]}, ${row.score}, ${row.streak}, ${row.solutionsLang})
      `,
      { discard: true }
    );
  });

const fullEnBoard = [
  { score: 100, streak: 0, solutionsLang: "En" },
  { score: 99, streak: 0, solutionsLang: "En" },
  { score: 98, streak: 0, solutionsLang: "En" },
  { score: 97, streak: 0, solutionsLang: "En" },
  { score: 96, streak: 0, solutionsLang: "En" },
  { score: 95, streak: 0, solutionsLang: "En" },
  { score: 94, streak: 0, solutionsLang: "En" },
  { score: 93, streak: 0, solutionsLang: "En" },
  { score: 92, streak: 0, solutionsLang: "En" },
  { score: 91, streak: 0, solutionsLang: "En" },
] as const;

// The same service graph the production RPC handler builds (HighScoreDB over
// SqlClient), only with the driver swapped for the test container
const HighScoreDBLive = HighScoreDB.layerWithoutDependencies.pipe(Layer.provideMerge(PgContainer.ClientLive));

describe("high-score-db e2e", () => {
  it.layer(HighScoreDBLive, { timeout: "120 seconds" })("HighScoreDB.layerWithoutDependencies", (it) => {
    it.effect("returns a language's top ten ordered by score, then streak", () =>
      Effect.gen(function* () {
        yield* seedEntries([
          { score: 100, streak: 1, solutionsLang: "En" },
          { score: 200, streak: 2, solutionsLang: "En" },
          { score: 200, streak: 5, solutionsLang: "En" },
          { score: 150, streak: 9, solutionsLang: "En" },
          { score: 50, streak: 0, solutionsLang: "En" },
          { score: 120, streak: 0, solutionsLang: "En" },
          { score: 130, streak: 0, solutionsLang: "En" },
          { score: 140, streak: 0, solutionsLang: "En" },
          { score: 110, streak: 0, solutionsLang: "En" },
          { score: 90, streak: 0, solutionsLang: "En" },
          { score: 80, streak: 0, solutionsLang: "En" },
          { score: 60, streak: 0, solutionsLang: "En" },
          { score: 999, streak: 0, solutionsLang: "Pl" },
          { score: 998, streak: 0, solutionsLang: "Pl" },
        ]);

        const db = yield* HighScoreDB;
        const top10 = yield* db.top10HighScores("En");

        expect(top10.map((entry) => entry.id)).toStrictEqual([3, 2, 4, 8, 7, 6, 9, 1, 10, 11]);
        expect(top10[0]).toMatchObject({ playerName: "AAC", score: 200, streak: 5, solutionsLang: "En" });
      })
    );

    it.effect("inserts a qualifying submission on a full board and returns its id", () =>
      Effect.gen(function* () {
        yield* seedEntries(fullEnBoard);
        const sql = yield* SqlClient.SqlClient;
        const db = yield* HighScoreDB;

        const id = yield* db.addNewHighScore(new AddNewHighScore({ playerName: "ZZZ", score: 95, streak: 0, solutionsLang: "En" }));

        expect(id).toStrictEqual(Option.some(11));
        const rows = yield* sql`SELECT player_name, score, streak, solutions_lang FROM high_score WHERE player_name = 'ZZZ'`;
        expect(rows).toStrictEqual([{ playerName: "ZZZ", score: 95, streak: 0, solutionsLang: "En" }]);
      })
    );

    it.effect("returns none and writes nothing when a full board does not yield", () =>
      Effect.gen(function* () {
        yield* seedEntries(fullEnBoard);
        const sql = yield* SqlClient.SqlClient;
        const db = yield* HighScoreDB;

        const id = yield* db.addNewHighScore(new AddNewHighScore({ playerName: "ZZZ", score: 91, streak: 0, solutionsLang: "En" }));

        expect(id).toStrictEqual(Option.none());
        const rows = yield* sql`SELECT id FROM high_score`;
        expect(rows).toHaveLength(10);
      })
    );
  });
});
