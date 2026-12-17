// services, features, and other libraries
import { RuntimeAtom } from "@/lib/runtime-client";
import { sessionIdAtom } from "@/features/player/state/player";
import { toastManager } from "@/ui/toastify";
import { createGameState } from "./create-game-state";

// types
export type { RunAction } from "@/features/game/state/factories/run-action";

// Production owns exactly one game instance. The UI keeps importing the same
// atom names from the feature state modules, which re-export this instance.
const gameState = createGameState(RuntimeAtom, {
  sessionId: sessionIdAtom,

  // The real toast sink lives in the UI layer; injecting it here keeps the
  // machine modules (and their tests) free of the Base UI/React runtime
  showToast: (toast) => void toastManager.add(toast),
});

export const {
  // Global machines
  modalMachineAtom,
  modalMachineSendAtom,
  modalIsOpenAtom,
  alertMachineAtom,
  alertMachineSendAtom,
  alertIsForfeitRunAtom,

  // Settings
  gameSettingsMachineAtom,
  gameSettingsMachineSendAtom,
  gameSettingsSolutionsLanguageAtom,
  gameSettingsVoiceAtom,
  gameSettingsVoiceVolumeAtom,
  gameSettingsVoiceRateAtom,
  gameSettingsVoicePitchAtom,

  // High score
  highScoreMachineAtom,
  highScoreMachineSendAtom,
  highScoreNewHighScoreIdAtom,
  highScoreIsSubmittingAtom,
  highScoreIsFormVisibleAtom,
  top10HighScoresAtom,

  // Run session
  runSessionMachineAtom,
  runSessionMachineSendAtom,
  runSessionRunIdAtom,
  runSessionCreatedAtAtom,
  runSessionRunScoreAtom,
  runSessionStreakAtom,
  runSessionBestRunScoreAtom,
  runSessionBestStreakAtom,
  runResultAtom,
  confirmForfeitRunAtom,

  // Word challenge
  wordChallengeMachineAtom,
  wordChallengeMachineSendAtom,
  wordChallengeTheSecretWordAtom,
  wordChallengeCurrentGuessWordAtom,
  wordChallengeWordleGuessesAtom,
  wordChallengeCurrentTurnAtom,
  wordChallengeStartTimeAtom,
  wordChallengeWordScoreAtom,
  wordChallengeIsRejectedAtom,
  wordChallengeHasWonAtom,
  wordChallengePotentialScoreAtom,
  wordChallengeWordleGridAtom,
  wordChallengeKeypadColorsAtom,

  // Game data
  gameDataMachineAtom,
  gameDataMachineSendAtom,
  gameDataKeypadAtom,
  gameDataPhaseAtom,

  // Word metadata
  wordMetaMachineAtom,
  wordMetaMachineSendAtom,
  wordMetaTheRiddleAtom,
  wordMetaWordDefinitionAtom,
  wordMetaTheRiddleAudioAtom,
  wordMetaWordDefinitionAudioAtom,
  wordMetaIsAwaitingAtom,
  wordMetaIsLoadingAtom,

  // Keyboard
  keyboardMachineAtom,
  keyboardMachineSendAtom,

  // Overdrive hacks
  overdriveHacksMachineAtom,
  overdriveHacksMachineSendAtom,
  requestOverdriveHackAtom,
  overdriveHacksEmpNukedLettersAtom,
  overdriveHacksSonarRevealsAtom,
  overdriveHacksTheOverrideAtom,
  overdriveHacksTheOverrideAudioAtom,
  overdriveHacksIsApplyingOverrideAtom,
  overdriveHacksIsIdleAtom,
  overdriveHacksKeypadColorsAtom,
  overdriveHacksWordleGridAtom,

  // Derived
  runActionAtom,
  overdriveHacksCanApplyHackAtom,
} = gameState;
