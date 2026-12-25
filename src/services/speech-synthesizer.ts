// services, features, and other libraries
import { Array, Context, Effect, Layer, Option } from "effect";
import { matchLanguage } from "@/features/game/domain/helpers";

// types
import type { SolutionsLanguage } from "@/features/game/domain/models";

// The voice settings a speak call reads at invocation time
export interface SpeechSettings {
  readonly solutionsLanguage: SolutionsLanguage;
  readonly voiceName: string | null;
  readonly volume: number;
  readonly rate: number;
  readonly pitch: number;
}

// Resolve a voice through a fallback chain, most specific first: stored name,
// default in the active language, first in the active language, then any voice
const selectVoice = (voices: readonly SpeechSynthesisVoice[], settings: SpeechSettings) => {
  const targetLangPrefix = matchLanguage(settings.solutionsLanguage, "en", "pl");
  const matchingLangs = Array.filter(voices, (voice) => voice.lang.toLowerCase().startsWith(targetLangPrefix));

  const exactByName = Array.findFirst(voices, (voice) => voice.name === settings.voiceName);
  const defaultInLang = Array.findFirst(matchingLangs, (voice) => voice.default);
  const anyInLang = Array.head(matchingLangs);
  const fallback = Array.head(voices);

  return Option.firstSomeOf([exactByName, defaultInLang, anyInLang, fallback]);
};

// Browser-side speech synthesis; the service owns the environment guard and
// voice resolution, while callers pass the current settings snapshot
export class SpeechSynthesizer extends Context.Service<SpeechSynthesizer>()("SpeechSynthesizer", {
  make: Effect.succeed({
    speak: Effect.fn("SpeechSynthesizer.speak")(function* (sanitizedText: string, settings: SpeechSettings) {
      if (typeof window === "undefined" || !window.speechSynthesis) {
        yield* Effect.logWarning("Speech Synthesis is not supported in this environment.");
        return;
      }

      // Guard empty TTS input
      const trimmed = sanitizedText.trim();
      if (!trimmed) return;

      const synth = window.speechSynthesis;
      synth.cancel();

      const utterance = new SpeechSynthesisUtterance(trimmed);
      const selectedVoice = selectVoice(synth.getVoices(), settings);

      Option.match(selectedVoice, {
        onNone: () => {
          utterance.lang = matchLanguage(settings.solutionsLanguage, "en-US", "pl-PL");
        },
        onSome: (voice) => {
          utterance.voice = voice;
          // Android ignores the selected voice unless lang is synced from the voice object
          utterance.lang = voice.lang;
        },
      });

      utterance.volume = settings.volume;
      utterance.rate = settings.rate;
      utterance.pitch = settings.pitch;

      synth.speak(utterance);
    }),
  } as const),
}) {
  // Production: `make` as-is — browser globals are read at call time
  static readonly layer = Layer.effect(this, this.make);
}
