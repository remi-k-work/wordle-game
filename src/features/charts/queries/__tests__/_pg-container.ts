import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { PgClient } from "@effect/sql-pg";
import { Context, Effect, Layer, Redacted, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { pgConfig } from "@/lib/pg-config";

class ContainerError extends Schema.TaggedError<ContainerError, { readonly brand: unique symbol }>()("ContainerError", {
  cause: Schema.Defect(),
}) {}

export class PgContainer extends Context.Service<PgContainer>()("test/PgContainer", {
  make: Effect.acquireRelease(
    Effect.tryPromise({
      try: () => new PostgreSqlContainer("postgres:alpine").start(),
      catch: (cause) => new ContainerError({ cause }),
    }),
    (container) =>
      Effect.tryPromise({
        try: () => container.stop(),
        catch: (cause) => new ContainerError({ cause }),
      }).pipe(Effect.tapCause(Effect.logError), Effect.orDie)
  ).pipe(Effect.map((container) => ({ getConnectionUri: () => container.getConnectionUri() }) as const)),
}) {
  static layer = Layer.effect(this, this.make);

  static ClientLive = Layer.unwrap(
    Effect.gen(function* () {
      const container = yield* PgContainer;
      return PgClient.layer({ url: Redacted.make(container.getConnectionUri()), ...pgConfig });
    })
  ).pipe(Layer.provide(this.layer));
}

export const runDdlStatements = Effect.fnUntraced(function* (ddl: string) {
  const sql = yield* SqlClient.SqlClient;
  const statements = ddl
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);
  yield* Effect.forEach(statements, (statement) => sql.unsafe(statement));
});
