// services, features, and other libraries
import { Layer, Logger, ManagedRuntime } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Atom, AtomRegistry, Reactivity } from "effect/reactivity";
import { BrowserCrypto, BrowserKeyValueStore } from "@effect/platform-browser";
import { RpcGameClient } from "@/features/game/rpc/client";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { RpcTelemetryClient } from "@/features/telemetry/rpc/client";
import { RpcOverdriveHacksClient } from "@/features/overdrive-hacks/rpc/client";
import { TelemetryHub } from "@/features/telemetry/services/telemetry-hub";
import { HubTracerLayer } from "@/features/telemetry/services/hub-tracer";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { TelemetryWorkerLayer } from "@/features/telemetry/services/telemetry-worker";
import { sharedAtomRegistry } from "@/ui/atom-registry-provider";

// The service layers a caller may swap when rebuilding the runtime graph (the
// composition root). Logging and the telemetry hub/tracer are part of the shape
// and stay fixed. Each override is typed as the production layer it replaces, so
// a fake must provide the same service shape. The atom registry and KVS default
// to the browser singletons; tests substitute an isolated pair.
export interface MainLayerOverrides {
  readonly gameRpc?: typeof RpcGameClient.layer;
  readonly highScoreRpc?: typeof RpcHighScoreClient.layer;
  readonly overdriveHacksRpc?: typeof RpcOverdriveHacksClient.layer;
  readonly telemetryRpc?: typeof RpcTelemetryClient.layer;
  readonly telemetryTracker?: typeof TelemetryTracker.layer;
  readonly atomRegistry?: Layer.Layer<AtomRegistry.AtomRegistry>;
  readonly keyValueStore?: Layer.Layer<KeyValueStore.KeyValueStore>;
}

const LoggerLayer = Logger.layer([Logger.consolePretty()]);

// HubTracerLayer is a custom Effect Tracer that pushes ended spans into TelemetryHub's PubSub
const telemetryReadyLayer = (telemetryRpc: typeof RpcTelemetryClient.layer) =>
  Layer.mergeAll(HubTracerLayer, telemetryRpc, BrowserCrypto.layer).pipe(Layer.provideMerge(TelemetryHub.layer));

const sharedRegistryLayer = Layer.succeed(AtomRegistry.AtomRegistry, sharedAtomRegistry);
const AtomReadyLayer = Layer.mergeAll(sharedRegistryLayer, Reactivity.layer, BrowserKeyValueStore.layerLocalStorage);

// Rebuilds the atom base with the caller's substitutes; the production default
// stays the exact same layer graph (and therefore the same memoized services)
const makeAtomReadyLayer = ({ atomRegistry, keyValueStore }: MainLayerOverrides) =>
  atomRegistry === undefined && keyValueStore === undefined
    ? AtomReadyLayer
    : Layer.mergeAll(atomRegistry ?? sharedRegistryLayer, Reactivity.layer, keyValueStore ?? BrowserKeyValueStore.layerLocalStorage);

// Basis for every client-side runtime: console logging + all RPC clients + telemetry + atoms
export const makeMainLayer = (overrides: MainLayerOverrides = {}) =>
  Layer.mergeAll(
    LoggerLayer,
    overrides.gameRpc ?? RpcGameClient.layer,
    overrides.highScoreRpc ?? RpcHighScoreClient.layer,
    overrides.overdriveHacksRpc ?? RpcOverdriveHacksClient.layer,
    telemetryReadyLayer(overrides.telemetryRpc ?? RpcTelemetryClient.layer),
    overrides.telemetryTracker ?? TelemetryTracker.layer,
    makeAtomReadyLayer(overrides)
  );

// The telemetry-bootstrap runtime additionally runs the telemetry worker so the
// app can start collecting metrics
export const makeTelemetryStarterLayer = (overrides: Pick<MainLayerOverrides, "telemetryRpc"> = {}) =>
  Layer.mergeAll(LoggerLayer, TelemetryWorkerLayer, AtomReadyLayer).pipe(
    Layer.provideMerge(telemetryReadyLayer(overrides.telemetryRpc ?? RpcTelemetryClient.layer))
  );

// Builds one atom runtime and its `ManagedRuntime` over the same layer and memo
// map. Sharing the memo map is what lets two runtimes built from it (the app
// runtime and the telemetry starter) memoize the same telemetry services
// instead of constructing them twice; callers that must share services pass the
// same memo map to both calls.
export const makeRuntime = <A, E = never>(layer: Layer.Layer<A, E, never>, memoMap: Layer.MemoMap = Layer.makeMemoMapUnsafe()) => ({
  memoMap,
  RuntimeAtom: Atom.context({ memoMap })(layer),
  RuntimeClient: ManagedRuntime.make(layer, { memoMap }),
});

// Production: one memo map behind every exported runtime
const sharedMemoMap = Layer.makeMemoMapUnsafe();
const productionRuntime = makeRuntime(makeMainLayer(), sharedMemoMap);

// RuntimeTelemetryStarter = runs the telemetry worker; RuntimeAtom = the standard app runtime
export const RuntimeTelemetryStarter = Atom.context({ memoMap: sharedMemoMap })(makeTelemetryStarterLayer());

export const RuntimeAtom = productionRuntime.RuntimeAtom;
export const RuntimeClient = productionRuntime.RuntimeClient;
