// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { createEffectActor } from "@xstate/effect";
import { sendAndAwait } from "@xstate/effect/test";
import { makeGameSettingsMachine } from "@/features/settings/machines/game-settings";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { freshMetricRegistry } from "@/features/telemetry/services/__tests__/fresh-metric-registry";

// types
import type { GameCommandsShape } from "@/features/game/machines/protocol";

// constants
import { INITIAL_GAME_SETTINGS } from "@/features/settings/machines/game-settings/constants";

// The language toggle fans out to the peer machines through `commands`; these
// tests supply a recording command implementation at the machine's seam.
const toggles: string[] = [];

const recordingCommands: GameCommandsShape = {
  requestNextWord: Effect.void,
  endPuzzle: Effect.void,
  forfeitRun: Effect.void,
  applySolutionsLanguage: ({ solutionsLanguage }) => Effect.sync(() => void toggles.push(solutionsLanguage)),
  publishSecretWord: () => Effect.void,
  publishGameData: () => Effect.void,
};

const testLayer = Layer.mergeAll(AtomRegistry.layer, TelemetryTracker.layer, freshMetricRegistry);

const machine = makeGameSettingsMachine({ commands: () => recordingCommands });

describe("gameSettingsMachine", () => {
  it.effect("toggles the solutions language and fans out the new one", () =>
    Effect.gen(function* () {
      toggles.length = 0;
      const actor = yield* createEffectActor(machine, { input: INITIAL_GAME_SETTINGS });

      yield* sendAndAwait(actor, { type: "solutionsLanguageToggled" });

      expect(actor.getSnapshot().context.solutionsLanguage).toBe("Pl");
      expect(toggles).toEqual(["Pl"]);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("clamps the voice settings to their ranges", () =>
    Effect.gen(function* () {
      const actor = yield* createEffectActor(machine, { input: INITIAL_GAME_SETTINGS });

      yield* sendAndAwait(actor, { type: "voiceVolumeChanged", voiceVolume: 5 });
      yield* sendAndAwait(actor, { type: "voiceRateChanged", voiceRate: 0 });
      yield* sendAndAwait(actor, { type: "voicePitchChanged", voicePitch: 9 });

      expect(actor.getSnapshot().context).toMatchObject({ voiceVolume: 1, voiceRate: 0.5, voicePitch: 1.5 });
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );
});
