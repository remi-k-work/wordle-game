import { Effect, Layer } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { createEffectActor, createEffectLogic, waitFor } from "@xstate/effect";
import { sendAndAwait } from "@xstate/effect/test";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { freshMetricRegistry } from "@/features/telemetry/services/__tests__/fresh-metric-registry";
import type { Metric } from "effect";
import type { AnyActorLogic, EventFromLogic, SnapshotFrom } from "xstate";
import type { EffectActor, EffectActorOptions, EffectSourceArgs, RequirementsFrom } from "@xstate/effect";
import type { Scope } from "effect";

const machineTestLayer = Layer.mergeAll(AtomRegistry.layer, TelemetryTracker.layer, freshMetricRegistry);

type MachineTestServices = AtomRegistry.AtomRegistry | TelemetryTracker | Metric.MetricRegistry;
type PeerRequirements<TLogic extends AnyActorLogic> = Exclude<RequirementsFrom<TLogic>, MachineTestServices>;

export const hangLogic = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.never);

interface EventSink<E> {
  readonly atom: Atom.Writable<undefined, E>;
  readonly events: E[];
}

export const makeEventSink = <E>(): EventSink<E> => {
  const events: E[] = [];
  const atom = Atom.writable<undefined, E>(
    () => undefined,
    (_, event) => {
      events.push(event);
    }
  );
  return { atom, events };
};

export interface TestActorHandle<TLogic extends AnyActorLogic> {
  readonly actor: EffectActor<TLogic>;
  readonly send: (event: EventFromLogic<TLogic>) => ReturnType<typeof sendAndAwait<TLogic>>;
  readonly waitFor: (predicate: (snapshot: SnapshotFrom<TLogic>) => boolean) => ReturnType<typeof waitFor<EffectActor<TLogic>>>;
  readonly snapshot: () => SnapshotFrom<TLogic>;
}

export const withActor = <TLogic extends AnyActorLogic, A, E, RBody = never>(
  logic: TLogic,
  body: (handle: TestActorHandle<TLogic>) => Effect.Effect<A, E, RBody>,
  ...args: [PeerRequirements<TLogic>] extends [never]
    ? [options?: EffectActorOptions<TLogic> & { readonly layer?: Layer.Layer<never, never, never> }]
    : [options: EffectActorOptions<TLogic> & { readonly layer: Layer.Layer<PeerRequirements<TLogic>, never, never> }]
) => {
  // The test layers are defect-free, so the error channel is `never`; only the provided-services type stays open to merge generically
  const options = args[0] as (EffectActorOptions<TLogic> & { readonly layer?: Layer.Layer<any, never, never> }) | undefined;
  const extraLayer = (options?.layer ?? Layer.empty) as Layer.Layer<any, never, never>;
  const layer = Layer.merge(machineTestLayer, extraLayer);
  const startActor = createEffectActor as (
    l: TLogic,
    o?: EffectActorOptions<TLogic>
  ) => Effect.Effect<EffectActor<TLogic>, never, RequirementsFrom<TLogic> | Scope.Scope>;

  return Effect.gen(function* () {
    const actor = yield* startActor(logic, options);
    const handle: TestActorHandle<TLogic> = {
      actor,
      send: (event) => sendAndAwait(actor, event),
      waitFor: (predicate) => waitFor(actor, predicate),
      snapshot: () => actor.getSnapshot(),
    };
    return yield* body(handle);
  }).pipe(Effect.scoped, Effect.provide(layer));
};
