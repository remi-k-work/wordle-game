// services, features, and other libraries
import { Context, Effect, Layer } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { GameSettingsPeer } from "@/features/settings/machines/game-settings/service";

// types
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { TelemetryAttributes } from "@/features/telemetry/services/telemetry-tracker";

// The telemetry peer reads the atoms on every run, so the attributes are current at tracking time
export class GameTelemetry extends Context.Service<GameTelemetry, { readonly readAttributes: Effect.Effect<TelemetryAttributes> }>()("GameTelemetry") {}

// Builds the attributes from the instance's session id and the settings peer
export const makeGameTelemetryLayer = (sessionId: Atom.Atom<string>) =>
  Layer.effect(
    GameTelemetry,
    Effect.gen(function* () {
      const registry = yield* AtomRegistry.AtomRegistry;
      const settings = yield* GameSettingsPeer;
      return {
        readAttributes: Effect.gen(function* () {
          const sessionIdValue = yield* Atom.get(sessionId);
          const solutionsLanguage: SolutionsLanguage = yield* Atom.get(settings.solutionsLanguage);
          return { sessionId: sessionIdValue, solutionsLanguage } satisfies TelemetryAttributes;
        }).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
      };
    })
  );
