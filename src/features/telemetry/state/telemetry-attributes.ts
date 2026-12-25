// services, features, and other libraries
import { Context, Effect, Layer } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { GameSettingsPeer } from "@/features/settings/machines/game-settings/service";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";

// types
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { TelemetryAttributes } from "@/features/telemetry/services/telemetry-tracker";
import type { RunSession } from "@/features/game/machines/run-session/models";
import type { WordChallenge } from "@/features/game/machines/word-challenge/models";

// The instance-bound telemetry sink: reads current attributes on every event and forwards to the shared tracker
export class GameTelemetry extends Context.Service<
  GameTelemetry,
  {
    readonly trackStartedNewRun: Effect.Effect<void>;
    readonly trackForfeitedRun: (runSession: RunSession, wordChallenge: WordChallenge) => Effect.Effect<void>;
    readonly trackValidGuessSubmitted: (wordChallenge: WordChallenge) => Effect.Effect<void>;
    readonly trackInvalidGuessSubmitted: Effect.Effect<void>;
    readonly trackWordWon: (runSession: RunSession, wordChallenge: WordChallenge) => Effect.Effect<void>;
    readonly trackWordLost: (runSession: RunSession, wordChallenge: WordChallenge) => Effect.Effect<void>;
  }
>()("GameTelemetry") {}

// Builds the sink from the instance's session id and the settings peer
export const makeGameTelemetryLayer = (sessionId: Atom.Atom<string>) =>
  Layer.effect(
    GameTelemetry,
    Effect.gen(function* () {
      const registry = yield* AtomRegistry.AtomRegistry;
      const settings = yield* GameSettingsPeer;
      const tracker = yield* TelemetryTracker;

      const readAttributes = Effect.gen(function* () {
        const sessionIdValue = yield* Atom.get(sessionId);
        const solutionsLanguage: SolutionsLanguage = yield* Atom.get(settings.solutionsLanguage);
        return { sessionId: sessionIdValue, solutionsLanguage } satisfies TelemetryAttributes;
      }).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry));

      return {
        trackStartedNewRun: Effect.flatMap(readAttributes, (attributes) => tracker.trackStartedNewRun(attributes)),
        trackForfeitedRun: (runSession: RunSession, wordChallenge: WordChallenge) =>
          Effect.flatMap(readAttributes, (attributes) => tracker.trackForfeitedRun(attributes, runSession, wordChallenge)),
        trackValidGuessSubmitted: (wordChallenge: WordChallenge) =>
          Effect.flatMap(readAttributes, (attributes) => tracker.trackValidGuessSubmitted(attributes, wordChallenge)),
        trackInvalidGuessSubmitted: Effect.flatMap(readAttributes, (attributes) => tracker.trackInvalidGuessSubmitted(attributes)),
        trackWordWon: (runSession: RunSession, wordChallenge: WordChallenge) =>
          Effect.flatMap(readAttributes, (attributes) => tracker.trackWordWon(attributes, runSession, wordChallenge)),
        trackWordLost: (runSession: RunSession, wordChallenge: WordChallenge) =>
          Effect.flatMap(readAttributes, (attributes) => tracker.trackWordLost(attributes, runSession, wordChallenge)),
      };
    })
  );
