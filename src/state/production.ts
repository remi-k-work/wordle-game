// services, features, and other libraries
import { RuntimeAtom } from "@/lib/runtime-client";
import { sessionIdAtom } from "@/features/player/state/player";
import { createGameState } from "./create-game-state";

// Production owns exactly one game instance. The UI keeps importing the same
// atom names from the feature state modules, which re-export this instance.
const gameState = createGameState(RuntimeAtom, { sessionId: sessionIdAtom });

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

// The production-bound protocol, kept as named exports until the state tests
// move to `createGameState` in Step 9g
export const { applySolutionsLanguage, endPuzzle, forfeitRun, publishGameData, publishSecretWord, requestNextWord } = gameState.commands;
