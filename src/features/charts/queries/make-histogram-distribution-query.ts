// services, features, and other libraries
import { SqlClient, SqlSchema } from "effect/sql";
import { AnyChartArgs } from "@/features/charts/domain/models";

// types
import type { BucketAlias, RowCodec } from "@/features/charts/domain/models";
import type { MetricName } from "@/features/telemetry/domain/metrics";

export const makeHistogramDistributionQuery =
  (sql: SqlClient.SqlClient) =>
  <R extends RowCodec>(args: { metricName: MetricName; bucketAlias: BucketAlias; Result: R }) =>
    SqlSchema.findAll({
      Request: AnyChartArgs,
      Result: args.Result,
      execute: ({ sessionId, solutionsLanguage }) => sql`
      SELECT
        NULLIF(COALESCE((bucket->>0)::int, -1), -1) AS ${sql(args.bucketAlias)},
        COALESCE(SUM((bucket->>1)::int) FILTER (WHERE session_id = ${sessionId}), 0)::int AS personal,
        SUM((bucket->>1)::int)::int AS global
      FROM global_pulse,
      LATERAL jsonb_array_elements(metric_payload->'buckets') AS bucket
      WHERE metric_name = ${args.metricName}
        AND solutions_language = ${solutionsLanguage}
      GROUP BY COALESCE((bucket->>0)::int, -1)
      ORDER BY ${sql(args.bucketAlias)} ASC NULLS LAST`,
    });
