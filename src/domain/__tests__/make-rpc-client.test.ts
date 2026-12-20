import { assert, describe, it } from "@effect/vitest";
import { Effect, Exit, Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";
import { makeRpcClient } from "../helpers";
import { layerFake } from "./rpc-client-fake";

// `layerFake` is the test seam for every generated RPC client. These tests pin
// it on a throwaway group so it never drifts: provided methods are served, and
// an omitted method fails loudly instead of silently doing nothing.

class RpcMath extends RpcGroup.make(
  Rpc.make("double", {
    payload: { value: Schema.Finite },
    success: Schema.Finite,
  })
) {}

class RpcMathClient extends makeRpcClient("RpcMathClient", RpcMath, "/rpc/math") {}

describe("makeRpcClient", () => {
  it.effect("layerFake serves the implementation it was given", () =>
    Effect.gen(function* () {
      const client = yield* RpcMathClient;
      const result = yield* client.double({ value: 21 });

      assert.strictEqual(result, 42);
    }).pipe(
      Effect.provide(
        layerFake(RpcMathClient, {
          double: ({ value }) => Effect.succeed(value * 2),
        })
      )
    )
  );

  it.effect("layerFake fails loudly when an unimplemented method is called", () =>
    Effect.gen(function* () {
      const client = yield* RpcMathClient;
      const exit = yield* Effect.exit(client.double({ value: 1 }));

      assert.isTrue(Exit.isFailure(exit));
    }).pipe(Effect.provide(layerFake(RpcMathClient, {})))
  );
});
