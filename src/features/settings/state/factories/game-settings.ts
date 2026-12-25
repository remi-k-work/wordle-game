// services, features, and other libraries
import { Equal } from "effect";
import { Atom } from "effect/reactivity";
import { createActorAtoms } from "@xstate/effect/atom";
import { gameSettingsMachine } from "@/features/settings/machines/game-settings";
import { GameSettings } from "@/features/settings/machines/game-settings/models";
import { createMachineState } from "@/lib/machine-atoms";

// types
import type { KeyValueStore } from "effect/persistence";
import type { RequirementsFrom } from "@xstate/effect";

// constants
import { INITIAL_GAME_SETTINGS } from "@/features/settings/machines/game-settings/constants";

// Settings own a persisted KVS atom; the machine mirrors every snapshot back into it and hydrates its input from the first read
export const makeGameSettingsState = (runtime: Atom.AtomRuntime<RequirementsFrom<typeof gameSettingsMachine> | KeyValueStore.KeyValueStore, never>) => {
  // Persistent storage for game settings
  const gameSettingsAtom = Atom.kvs({
    runtime,
    key: "@wordle/gameSettings",
    schema: GameSettings,
    defaultValue: () => INITIAL_GAME_SETTINGS,
  }).pipe(Atom.keepAlive);

  const gameSettingsMachineBag = Atom.make((get) => createActorAtoms(runtime, gameSettingsMachine, { input: get.once(gameSettingsAtom) })).pipe(Atom.keepAlive);
  const { snapshot: gameSettingsMachineAtom, send: gameSettingsMachineSendAtom } = createMachineState(gameSettingsMachine, gameSettingsMachineBag, {
    onSnapshot: (get, snapshot) => {
      if (!Equal.equals(get.once(gameSettingsAtom), snapshot.context)) get.set(gameSettingsAtom, snapshot.context);
    },
  });

  // Specialized selectors for granular state access and optimized re-renders
  const gameSettingsSolutionsLanguageAtom = gameSettingsMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.solutionsLanguage));
  const gameSettingsVoiceAtom = gameSettingsMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.voiceVoice));
  const gameSettingsVoiceVolumeAtom = gameSettingsMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.voiceVolume));
  const gameSettingsVoiceRateAtom = gameSettingsMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.voiceRate));
  const gameSettingsVoicePitchAtom = gameSettingsMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.voicePitch));

  return {
    gameSettingsMachineAtom,
    gameSettingsMachineSendAtom,
    gameSettingsSolutionsLanguageAtom,
    gameSettingsVoiceAtom,
    gameSettingsVoiceVolumeAtom,
    gameSettingsVoiceRateAtom,
    gameSettingsVoicePitchAtom,
  };
};
