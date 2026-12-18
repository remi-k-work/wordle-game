// services, features, and other libraries
import { Effect, Layer } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { createEffectActor, createEffectLogic, waitFor } from "@xstate/effect";
import { sendAndAwait } from "@xstate/effect/test";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { freshMetricRegistry } from "@/features/telemetry/services/__tests__/fresh-metric-registry";

// types
import type { AnyActorLogic, EventFromLogic, SnapshotFrom } from "xstate";
import type { EffectActor, EffectActorOptions, EffectSourceArgs, RequirementsFrom } from "@xstate/effect";
import type { Scope } from "effect";

export const machineTestLayer = Layer.mergeAll(AtomRegistry.layer, TelemetryTracker.layer, freshMetricRegistry);

export const hangLogic = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.never);

export interface EventSink<E> {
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

export const withActor = <TLogic extends AnyActorLogic, A, E, RBody = never, RLayer = never, ELayer = never>(
  logic: TLogic,
  body: (handle: TestActorHandle<TLogic>) => Effect.Effect<A, E, RBody>,
  options?: EffectActorOptions<TLogic> & {
    readonly layer?: Layer.Layer<RLayer, ELayer>;
  }
) => {
  const layer = Layer.merge(machineTestLayer, (options?.layer ?? Layer.empty) as Layer.Layer<RLayer, ELayer>);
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
