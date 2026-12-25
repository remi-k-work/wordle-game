// services, features, and other libraries
import { SqlClient } from "effect/sql";
import { FailedWordsFrequencyData } from "@/features/charts/domain/models";
import { makeFrequencyQuery } from "./make-frequency-query";

export const failedWordsFrequencyQuery = (sql: SqlClient.SqlClient) =>
  makeFrequencyQuery(sql)({
    metricName: "failedWords",
    keyAlias: "word",
    Result: FailedWordsFrequencyData,
    ordering: "activity",
    limit: 15,
  });
