// services, features, and other libraries
import { Effect } from "effect";
import { AudioPlayer } from "@/services/audio-player";
import { RuntimeClient } from "@/lib/runtime-client";
import { gameSettingsVoiceVolumeAtom } from "@/state/production";

// Plays a generated MP3 buffer (e.g. from OpenRouter `generateSpeech`)
// Bytes live in `wordMetaTheRiddleAudioAtom`; playback outlives the caller on purpose
// A plain closure, not a `useCallback` (same reasoning as `useSpeakText`): the
// body reads no React state or props, and every call site wraps it in its own
// inline arrow
export function usePlayAudioBuffer() {
  return (audioBuffer: Uint8Array<ArrayBufferLike>) =>
    RuntimeClient.runFork(Effect.flatMap(AudioPlayer, (player) => player.play(audioBuffer, gameSettingsVoiceVolumeAtom)));
}
