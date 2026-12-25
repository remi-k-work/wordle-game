// services, features, and other libraries
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { gameSettingsMachineSendAtom, gameSettingsVoiceRateAtom } from "@/state/production";

// components
import { T } from "gt-react";
import { VoiceSlider } from "./voice-slider";

// types
import type { VoiceControl } from "./voice-slider";

// constants
import { VOICE_RATE_RANGE } from "@/features/settings/domain/constants";

// The control's name, label, and range travel together as one value, so the
// slider reads them from a single place instead of the component restating
// name, label, min, max and step as five separate props
const RATE_CONTROL = {
  name: "voiceRate",
  label: <T>Rate</T>,
  min: VOICE_RATE_RANGE.minimum,
  max: VOICE_RATE_RANGE.maximum,
  step: 0.05,
} as const satisfies VoiceControl;

export function Rate() {
  const voiceRate = useAtomValue(gameSettingsVoiceRateAtom);
  const gameSettingsMachineEvent = useAtomSet(gameSettingsMachineSendAtom);

  return (
    <VoiceSlider {...RATE_CONTROL} value={voiceRate} onValueChange={(value) => gameSettingsMachineEvent({ type: "voiceRateChanged", voiceRate: value })} />
  );
}
