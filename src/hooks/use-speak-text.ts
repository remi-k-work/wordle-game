// services, features, and other libraries
import { Array, Effect, Option } from "effect";
import { sharedAtomRegistry } from "@/ui/atom-registry-provider";
import { RuntimeClient } from "@/lib/runtime-client";
import {
  gameSettingsSolutionsLanguageAtom,
  gameSettingsVoicePitchAtom,
  gameSettingsVoiceRateAtom,
  gameSettingsVoiceAtom,
  gameSettingsVoiceVolumeAtom,
} from "@/state/production";
import { matchLanguage } from "@/features/game/domain/helpers";

export function useSpeakText() {
  return (sanitizedText: string) => {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      // Fire-and-forget through the shared client runtime so browser warnings share the app's logging sink
      RuntimeClient.runFork(Effect.logWarning("Speech Synthesis is not supported in this environment."));
      return;
    }

    // Guard empty TTS input
    const trimmed = sanitizedText.trim();
    if (!trimmed) return;

    // Cancel any current speech
    const synth = window.speechSynthesis;
    synth.cancel();

    // Voice settings are only needed at speak time, so they are read imperatively
    // from the shared registry here instead of being subscribed to in render
    const registry = sharedAtomRegistry;
    const solutionsLanguage = registry.get(gameSettingsSolutionsLanguageAtom);
    const voiceVoice = registry.get(gameSettingsVoiceAtom);
    const voiceVolume = registry.get(gameSettingsVoiceVolumeAtom);
    const voiceRate = registry.get(gameSettingsVoiceRateAtom);
    const voicePitch = registry.get(gameSettingsVoicePitchAtom);

    // Available voices are read at speak time too
    const voices = synth.getVoices();

    const utterance = new SpeechSynthesisUtterance(trimmed);

    // Find the voice through a fallback chain, most specific first
    const targetLangPrefix = matchLanguage(solutionsLanguage, "en", "pl");
    const matchingLangs = Array.filter(voices, (voice) => voice.lang.toLowerCase().startsWith(targetLangPrefix));

    // A previously stored voice name still wins
    const exactByName = Array.findFirst(voices, (voice) => voice.name === voiceVoice);

    // A "default: true" voice within the active language
    const defaultInLang = Array.findFirst(matchingLangs, (voice) => voice.default);

    // First voice whose lang starts with the active language prefix
    const anyInLang = Array.head(matchingLangs);

    // Last-resort, any voice we can find
    const fallback = Array.head(voices);

    const selectedVoice = Option.firstSomeOf([exactByName, defaultInLang, anyInLang, fallback]);

    // Set the voice and language appropriately
    if (Option.isSome(selectedVoice)) {
      utterance.voice = selectedVoice.value;

      // CRITICAL FOR ANDROID: Sync lang directly from the voice object
      utterance.lang = selectedVoice.value.lang;
    } else {
      utterance.lang = matchLanguage(solutionsLanguage, "en-US", "pl-PL");
    }

    // Set volume, rate, and pitch according to our voice settings
    utterance.volume = voiceVolume;
    utterance.rate = voiceRate;
    utterance.pitch = voicePitch;

    synth.speak(utterance);
  };
}
