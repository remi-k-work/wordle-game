// services, features, and other libraries
import { Number } from "effect";
import { setup } from "./setup";
import { makeGameSettingsActions } from "./actions";
import { otherSolutionsLanguage } from "@/features/game/domain/helpers";

// types
import type { GameSettings } from "./models";
import type { GameSettingsDeps } from "./actions";
export type { GameSettingsDeps } from "./actions";

// constants
import { VOICE_PITCH_RANGE, VOICE_RATE_RANGE, VOICE_VOLUME_RANGE } from "@/features/settings/domain/constants";

// Built per instance: the language toggle fans out through the injected
// commands (see `GameSettingsDeps`)
export const makeGameSettingsMachine = (deps: GameSettingsDeps = {}) =>
  setup.extend({ actions: makeGameSettingsActions(deps) }).createMachine({
    id: "gameSettings",
    context: ({ input }) => ({ ...input }) satisfies GameSettings,
    initial: "active",

    states: {
      active: {
        on: {
          solutionsLanguageToggled: (args, enq) => {
            const solutionsLanguage = otherSolutionsLanguage(args.context.solutionsLanguage);
            enq(args.actions.onSolutionsLanguageToggled, { self: args.self, solutionsLanguage });
            return { context: { ...args.context, solutionsLanguage } };
          },

          voiceChanged: { context: ({ context, event }) => ({ ...context, voiceVoice: event.voiceVoice }) },
          voiceVolumeChanged: { context: ({ context, event }) => ({ ...context, voiceVolume: Number.clamp(VOICE_VOLUME_RANGE)(event.voiceVolume) }) },
          voiceRateChanged: { context: ({ context, event }) => ({ ...context, voiceRate: Number.clamp(VOICE_RATE_RANGE)(event.voiceRate) }) },
          voicePitchChanged: { context: ({ context, event }) => ({ ...context, voicePitch: Number.clamp(VOICE_PITCH_RANGE)(event.voicePitch) }) },
        },
      },
    },
  });

// Production builds one instance from the module-scope defaults; the composition
// root calls `makeGameSettingsMachine` with one game instance's commands
export const gameSettingsMachine = makeGameSettingsMachine();
