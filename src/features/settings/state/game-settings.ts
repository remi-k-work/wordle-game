// services, features, and other libraries
// The production instance lives in the composition root; this module keeps the
// UI-facing atom names stable
export {
  gameSettingsMachineAtom,
  gameSettingsMachineSendAtom,
  gameSettingsSolutionsLanguageAtom,
  gameSettingsVoiceAtom,
  gameSettingsVoicePitchAtom,
  gameSettingsVoiceRateAtom,
  gameSettingsVoiceVolumeAtom,
} from "@/state/production";
