// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { SpeechSynthesizer } from "@/services/speech-synthesizer";
import { RuntimeClient } from "@/lib/runtime-client";
import {
  gameSettingsSolutionsLanguageAtom,
  gameSettingsVoiceAtom,
  gameSettingsVoicePitchAtom,
  gameSettingsVoiceRateAtom,
  gameSettingsVoiceVolumeAtom,
} from "@/state/production";

// Speaks sanitized text with the browser's synthesiser. Voice settings are read
// at click time through the runtime's AtomRegistry instead of being subscribed to in render.
// A plain closure, not a `useCallback`: the body reads no React state or props
export function useSpeakText() {
  return (sanitizedText: string) => {
    RuntimeClient.runFork(
      Effect.gen(function* () {
        const settings = yield* Effect.all({
          solutionsLanguage: Atom.get(gameSettingsSolutionsLanguageAtom),
          voiceName: Atom.get(gameSettingsVoiceAtom),
          volume: Atom.get(gameSettingsVoiceVolumeAtom),
          rate: Atom.get(gameSettingsVoiceRateAtom),
          pitch: Atom.get(gameSettingsVoicePitchAtom),
        });
        const synthesizer = yield* SpeechSynthesizer;
        yield* synthesizer.speak(sanitizedText, settings);
      })
    );
  };
}
