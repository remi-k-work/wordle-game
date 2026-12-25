// services, features, and other libraries
import { Effect, Layer } from "effect";
import { RpcTelemetry } from "./requests";
import { TelemetryDB } from "@/features/telemetry/services/telemetry-db";
import { ChartsDB } from "@/features/charts/services/charts-db";
import { makeRpcHandler } from "@/domain/helpers.server";

// constants
import { RPC_TELEMETRY_PATH } from "@/domain/constants";

// Every handler forwards directly to the DB services resolved once when the layer is built
const RpcTelemetryLayer = RpcTelemetry.toLayer(
  Effect.gen(function* () {
    const telemetryDb = yield* TelemetryDB;
    const chartsDb = yield* ChartsDB;

    return {
      addGlobalPulse: telemetryDb.addGlobalPulse,
      addArcadeRunSummary: telemetryDb.addArcadeRunSummary,
      addRunWordEvent: telemetryDb.addRunWordEvent,
      getGuessDistribution: chartsDb.getGuessDistribution,
      getTimeToSolveDistribution: chartsDb.getTimeToSolveDistribution,
      getArcadeStreakDistribution: chartsDb.getArcadeStreakDistribution,
      getOpeningGuessesFrequency: chartsDb.getOpeningGuessesFrequency,
      getFailedWordsFrequency: chartsDb.getFailedWordsFrequency,
      getRunDeathReasonFrequency: chartsDb.getRunDeathReasonFrequency,
      getAnyCounter: chartsDb.getAnyCounter,
      getAnyAvgStat: chartsDb.getAnyAvgStat,
      getHardestWordsLeaderboard: chartsDb.getHardestWordsLeaderboard,
      getBestRunTrophyCard: chartsDb.getBestRunTrophyCard,
    };
  })
  // `provide` (not `provideMerge`) is deliberate: makeRpcHandler must claim only the Rpc.ToHandler output, never the DB services themselves
).pipe(Layer.provide(Layer.mergeAll(TelemetryDB.layer, ChartsDB.layer)));

export const handler = makeRpcHandler(RpcTelemetry, RPC_TELEMETRY_PATH, RpcTelemetryLayer);
