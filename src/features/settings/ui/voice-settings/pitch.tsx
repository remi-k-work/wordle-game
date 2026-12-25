// services, features, and other libraries
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { gameSettingsMachineSendAtom, gameSettingsVoicePitchAtom } from "@/state/production";

// components
import { T } from "gt-react";
import { VoiceSlider } from "./voice-slider";

// types
import type { VoiceControl } from "./voice-slider";

// constants
import { VOICE_PITCH_RANGE } from "@/features/settings/domain/constants";

// The control's name, label, and range travel together as one value, so the
// slider reads them from a single place instead of the component restating
// name, label, min, max and step as five separate props
const PITCH_CONTROL = {
  name: "voicePitch",
  label: <T>Pitch</T>,
  min: VOICE_PITCH_RANGE.minimum,
  max: VOICE_PITCH_RANGE.maximum,
  step: 0.1,
} as const satisfies VoiceControl;

export function Pitch() {
  const voicePitch = useAtomValue(gameSettingsVoicePitchAtom);
  const gameSettingsMachineEvent = useAtomSet(gameSettingsMachineSendAtom);

  return (
    <VoiceSlider {...PITCH_CONTROL} value={voicePitch} onValueChange={(value) => gameSettingsMachineEvent({ type: "voicePitchChanged", voicePitch: value })} />
  );
}
