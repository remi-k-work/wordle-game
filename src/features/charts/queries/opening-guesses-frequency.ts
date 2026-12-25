// services, features, and other libraries
import { SqlClient } from "effect/sql";
import { OpeningGuessesFrequencyData } from "@/features/charts/domain/models";
import { makeFrequencyQuery } from "./make-frequency-query";

export const openingGuessesFrequencyQuery = (sql: SqlClient.SqlClient) =>
  makeFrequencyQuery(sql)({
    metricName: "openingGuesses",
    keyAlias: "word",
    Result: OpeningGuessesFrequencyData,
    ordering: "activity",
    limit: 15,
  });
