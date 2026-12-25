// services, features, and other libraries
import { SqlClient } from "effect/sql";
import { RunDeathReasonFrequencyData } from "@/features/charts/domain/models";
import { makeFrequencyQuery } from "./make-frequency-query";

// types
import type { MetricName } from "@/features/telemetry/domain/metrics";

const metricName = "runDeathReason" satisfies MetricName;

export const runDeathReasonFrequencyQuery = (sql: SqlClient.SqlClient) =>
  makeFrequencyQuery(sql)({
    metricName,
    keyAlias: "reason",
    Result: RunDeathReasonFrequencyData,
    ordering: "alphabetical",
  });
