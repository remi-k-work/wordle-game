// services, features, and other libraries
import { Layer, Logger, ManagedRuntime } from "effect";
import { KeyValueStore } from "effect/persistence";
import { Atom, AtomRegistry, Reactivity } from "effect/reactivity";
import { BrowserKeyValueStore } from "@effect/platform-browser";
import { RpcGameClient } from "@/features/game/rpc/client";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { RpcTelemetryClient } from "@/features/telemetry/rpc/client";
import { RpcOverdriveHacksClient } from "@/features/overdrive-hacks/rpc/client";
import { TelemetryHub } from "@/features/telemetry/services/telemetry-hub";
import { HubTracerLayer } from "@/features/telemetry/services/hub-tracer";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { TelemetryIngest } from "@/features/telemetry/services/telemetry-ingest";
import { TelemetryWorkerLayer } from "@/features/telemetry/services/telemetry-worker";
import { AudioPlayer } from "@/services/audio-player";
import { SonarPing } from "@/services/sonar-ping";
import { SpeechSynthesizer } from "@/services/speech-synthesizer";
import { sharedAtomRegistry } from "@/ui/atom-registry-provider";

// The service layers a caller may swap when rebuilding the runtime graph (the composition root)
interface MainLayerOverrides {
  readonly gameRpc?: typeof RpcGameClient.layer;
  readonly highScoreRpc?: typeof RpcHighScoreClient.layer;
  readonly overdriveHacksRpc?: typeof RpcOverdriveHacksClient.layer;
  readonly telemetryRpc?: typeof RpcTelemetryClient.layer;
  readonly atomRegistry?: Layer.Layer<AtomRegistry.AtomRegistry>;
  readonly keyValueStore?: Layer.Layer<KeyValueStore.KeyValueStore>;
}

const LoggerLayer = Logger.layer([Logger.consolePretty()]);

// HubTracerLayer is a custom Effect Tracer that pushes ended spans into TelemetryHub's PubSub
const hubTracerLayer = HubTracerLayer.pipe(Layer.provideMerge(TelemetryHub.layer));
const telemetryReadyLayer = (telemetryRpc: typeof RpcTelemetryClient.layer) => Layer.mergeAll(hubTracerLayer, telemetryRpc);

const sharedRegistryLayer = Layer.succeed(AtomRegistry.AtomRegistry, sharedAtomRegistry);
const AtomReadyLayer = Layer.mergeAll(sharedRegistryLayer, Reactivity.layer, BrowserKeyValueStore.layerLocalStorage);

// Rebuilds the atom base with the caller's substitutes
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
    TelemetryTracker.layer,
    AudioPlayer.layer,
    SonarPing.layer,
    SpeechSynthesizer.layer,
    makeAtomReadyLayer(overrides)
  );

// The telemetry-bootstrap runtime additionally runs the telemetry worker so the app can start collecting metrics
const makeTelemetryStarterLayer = () =>
  Layer.mergeAll(LoggerLayer, TelemetryWorkerLayer.pipe(Layer.provideMerge(TelemetryIngest.layer), Layer.provideMerge(hubTracerLayer)), AtomReadyLayer);

// Builds one atom runtime and its `ManagedRuntime` over the same layer and memo map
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
