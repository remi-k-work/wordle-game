// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { makeGameSettingsMachine } from "@/features/settings/machines/game-settings";
import { withActor } from "@/lib/__tests__/machine-harness";
import { makeCommandsStub } from "@/features/game/machines/__tests__/stubs";

// constants
import { INITIAL_GAME_SETTINGS } from "@/features/settings/machines/game-settings/constants";

describe("gameSettingsMachine", () => {
  it.effect("toggles the solutions language and fans out the new one", () => {
    const { commands, calls } = makeCommandsStub();
    const machine = makeGameSettingsMachine({ commands: () => commands });
    return withActor(
      machine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "solutionsLanguageToggled" });

          expect(snapshot().context.solutionsLanguage).toBe("Pl");
          expect(calls).toEqual(["applySolutionsLanguage:Pl"]);
        }),
      { input: INITIAL_GAME_SETTINGS }
    );
  });

  it.effect("clamps the voice settings to their ranges", () => {
    const { commands } = makeCommandsStub();
    const machine = makeGameSettingsMachine({ commands: () => commands });
    return withActor(
      machine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "voiceVolumeChanged", voiceVolume: 5 });
          yield* send({ type: "voiceRateChanged", voiceRate: 0 });
          yield* send({ type: "voicePitchChanged", voicePitch: 9 });

          expect(snapshot().context).toMatchObject({ voiceVolume: 1, voiceRate: 0.5, voicePitch: 1.5 });
        }),
      { input: INITIAL_GAME_SETTINGS }
    );
  });
});
