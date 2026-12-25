// services, features, and other libraries
import { Effect, Layer } from "effect";
import { RpcHighScore } from "./requests";
import { HighScoreDB } from "@/features/high-score/services/high-score-db";
import { makeRpcHandler } from "@/domain/helpers.server";

// constants
import { RPC_HIGH_SCORE_PATH } from "@/domain/constants";

// Every handler forwards directly to the DB service resolved once when the layer is built
const RpcHighScoreLayer = RpcHighScore.toLayer(
  Effect.gen(function* () {
    const db = yield* HighScoreDB;

    return {
      top10HighScores: db.top10HighScores,
      addNewHighScore: db.addNewHighScore,
    };
  })
).pipe(Layer.provide(HighScoreDB.layer));

export const handler = makeRpcHandler(RpcHighScore, RPC_HIGH_SCORE_PATH, RpcHighScoreLayer);
