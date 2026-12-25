// services, features, and other libraries
import { SqlClient, SqlSchema } from "effect/sql";
import { AnyChartArgs } from "@/features/charts/domain/models";

// types
import type { RowCodec } from "@/features/charts/domain/models";
import type { MetricName } from "@/features/telemetry/domain/metrics";

type FrequencyKeyAlias = "word" | "reason";
type FrequencyOrdering = "activity" | "alphabetical";

// Shared frequency aggregation over a metric's occurrence map; callers choose the key column, ordering, and optional cap
export const makeFrequencyQuery =
  (sql: SqlClient.SqlClient) =>
  <R extends RowCodec>(args: { metricName: MetricName; keyAlias: FrequencyKeyAlias; Result: R; ordering: FrequencyOrdering; limit?: number }) =>
    SqlSchema.findAll({
      Request: AnyChartArgs,
      Result: args.Result,
      execute: ({ sessionId, solutionsLanguage }) => {
        const orderBy =
          args.ordering === "alphabetical"
            ? sql`kv.key ASC`
            : sql`
        CASE WHEN COALESCE(SUM(kv.value::int) FILTER (WHERE session_id = ${sessionId}), 0) > 0 THEN 1 ELSE 0 END DESC,
        SUM(kv.value::int) DESC,
        COALESCE(SUM(kv.value::int) FILTER (WHERE session_id = ${sessionId}), 0) DESC,
        kv.key ASC`;
        const limit = args.limit === undefined ? sql`` : sql`LIMIT ${sql.literal(String(args.limit))}`;

        return sql`
      SELECT
        kv.key AS ${sql(args.keyAlias)},
        COALESCE(SUM(kv.value::int) FILTER (WHERE session_id = ${sessionId}), 0)::int AS personal,
        SUM(kv.value::int)::int AS global
      FROM global_pulse,
      LATERAL jsonb_each_text(metric_payload->'occurrences') AS kv(key, value)
      WHERE metric_name = ${args.metricName}
        AND solutions_language = ${solutionsLanguage}
      GROUP BY kv.key
      ORDER BY ${orderBy}
      ${limit}`;
      },
    });
