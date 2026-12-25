// services, features, and other libraries
import { Array } from "effect";
import { matchLanguage } from "@/features/game/domain/helpers";

// types
import type { SolutionsLanguage } from "@/features/game/domain/models";

// Voices matching the active solutions language's locale prefix (en / pl)
export const voicesForLanguage = (voices: readonly SpeechSynthesisVoice[], solutionsLanguage: SolutionsLanguage) => {
  const targetLangPrefix = matchLanguage(solutionsLanguage, "en", "pl");
  return Array.filter(voices, (voice) => voice.lang.toLowerCase().startsWith(targetLangPrefix));
};
