import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { PgClient } from "@effect/sql-pg";
import { Context, Effect, Layer, Redacted, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { pgConfig } from "@/lib/pg-config";

class ContainerError extends Schema.TaggedError<ContainerError, { readonly brand: unique symbol }>()("ContainerError", {
  cause: Schema.Defect(),
}) {}

class PgContainer extends Context.Service<PgContainer>()("test/PgContainer", {
  make: Effect.acquireRelease(
    Effect.tryPromise({
      try: () => new PostgreSqlContainer("postgres:alpine").start(),
      catch: (cause) => new ContainerError({ cause }),
    }),
    (container) =>
      Effect.tryPromise({
        try: () => container.stop(),
        catch: (cause) => new ContainerError({ cause }),
      })
        // tryPromise maps a sync stop() throw or rejection to a typed ContainerError;
        // tapCause logs it and orDie escalates it, so a cleanup failure is never silent
        .pipe(Effect.tapCause(Effect.logError), Effect.orDie)
  ).pipe(Effect.map((container) => ({ getConnectionUri: () => container.getConnectionUri() }) as const)),
}) {
  static layer = Layer.effect(this, this.make);

  // Reuses pgConfig so the test exercises the same column-alias rewriting as production (F1)
  static ClientLive = Layer.unwrap(
    Effect.gen(function* () {
      const container = yield* PgContainer;
      return PgClient.layer({ url: Redacted.make(container.getConnectionUri()), ...pgConfig });
    })
  ).pipe(Layer.provide(this.layer));
}

export { PgContainer };

// The native pg client rejects multi-statement prepared statements, so split test DDL on plain `;` (fixtures contain no embedded `;`)
export const runDdlStatements = Effect.fnUntraced(function* (ddl: string) {
  const sql = yield* SqlClient.SqlClient;
  const statements = ddl
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
  yield* Effect.forEach(statements, (statement) => sql.unsafe(statement));
});
