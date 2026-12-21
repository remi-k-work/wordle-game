import { Context, Effect, Layer } from "effect";

// A test-only fake for an RPC client: each method takes the same payload input as the real client and returns an Effect of the decoded success
export type RpcClientFake<Client> =
  Client extends Context.Key<any, infer Shape>
    ? {
        readonly [K in keyof Shape]?: Shape[K] extends (input: infer Payload, ...args: Array<any>) => Effect.Effect<infer Success, any, any>
          ? (payload: Payload) => Effect.Effect<Success>
          : never;
      }
    : never;

// `Layer.mock` cannot name the loosened `RpcClientFake` shape directly (the real client methods are generic)
export const layerFake = <I, S extends object>(client: Context.Key<I, S>, fake: RpcClientFake<Context.Key<I, S>>): Layer.Layer<I> =>
  Layer.mock(client, fake as Layer.PartialEffectful<S>);

// The layer type a test helper should accept for an RPC client key
export type RpcClientLayer<Client> = Layer.Layer<Context.Service.Identifier<Client>>;
