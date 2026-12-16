// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";

// types
import type { AtomRegistry } from "effect/reactivity";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { TelemetryAttributes } from "@/features/telemetry/services/telemetry-tracker";

// An Effect rather than a thunk: Effect is already lazy, and its body reads the
// atoms on every run, so the attributes are current at the moment of tracking
type TelemetryAttributesEffect = Effect.Effect<TelemetryAttributes, never, AtomRegistry.AtomRegistry>;

export interface TelemetryAttributesDeps {
  readonly sessionId: Atom.Atom<string>;
  readonly solutionsLanguage: Atom.Atom<SolutionsLanguage>;
}

// The only place telemetry reads application state; callers yield it inside the
// same effect as the tracked action, so the attributes are never captured
// earlier. Both inputs are injected so a composition root can read one game
// instance's settings and the app's session.
export const makeTelemetryAttributes = (deps: TelemetryAttributesDeps): TelemetryAttributesEffect =>
  Effect.gen(function* () {
    const sessionId = yield* Atom.get(deps.sessionId);
    const solutionsLanguage = yield* Atom.get(deps.solutionsLanguage);
    return { sessionId, solutionsLanguage } satisfies TelemetryAttributes;
  });
