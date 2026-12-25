// services, features, and other libraries
import { Effect } from "effect";
import { SpeechSynthesizer } from "@/services/speech-synthesizer";
import { RuntimeClient } from "@/lib/runtime-client";
import { sharedAtomRegistry } from "@/ui/atom-registry-provider";
import {
  gameSettingsSolutionsLanguageAtom,
  gameSettingsVoiceAtom,
  gameSettingsVoicePitchAtom,
  gameSettingsVoiceRateAtom,
  gameSettingsVoiceVolumeAtom,
} from "@/state/production";

// Speaks sanitized text with the browser's synthesiser. Voice settings are read
// imperatively at click time instead of being subscribed to in render. A plain
// closure, not a `useCallback`: the body reads no React state or props
export function useSpeakText() {
  return (sanitizedText: string) => {
    const registry = sharedAtomRegistry;
    const settings = {
      solutionsLanguage: registry.get(gameSettingsSolutionsLanguageAtom),
      voiceName: registry.get(gameSettingsVoiceAtom),
      volume: registry.get(gameSettingsVoiceVolumeAtom),
      rate: registry.get(gameSettingsVoiceRateAtom),
      pitch: registry.get(gameSettingsVoicePitchAtom),
    };

    RuntimeClient.runFork(Effect.flatMap(SpeechSynthesizer, (synthesizer) => synthesizer.speak(sanitizedText, settings)));
  };
}
