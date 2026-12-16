// services, features, and other libraries
import { Atom } from "effect/reactivity";
import { makeAlertState } from "@/state/factories/alert";
import { makeModalState } from "@/state/factories/modal";
import { makeGameCommands } from "@/features/game/state/factories/commands";
import { makeGameDataState } from "@/features/game/state/factories/game-data";
import { makeKeyboardState } from "@/features/game/state/factories/keyboard";
import { makeConfirmForfeitRunAtom, makeRunSessionState } from "@/features/game/state/factories/run-session";
import { makeRunActionAtom } from "@/features/game/state/factories/run-action";
import { makeWordChallengeState } from "@/features/game/state/factories/word-challenge";
import { makeWordMetaState } from "@/features/game/state/factories/word-meta";
import { makeOverdriveHacksState } from "@/features/overdrive-hacks/state/factories/overdrive-hacks";
import { makeOverdriveHacksCanApplyHackAtom } from "@/features/overdrive-hacks/state/factories/can-apply";
import { makeGameSettingsState } from "@/features/settings/state/factories/game-settings";
import { makeHighScoreState } from "@/features/high-score/state/factories/high-score";
import { makeTelemetryAttributes } from "@/features/telemetry/state/telemetry-attributes";

// types
import type { GameCommandsProvider, GameCommandsShape } from "@/features/game/machines/protocol";
import type { WordChallengeDelays } from "@/features/game/machines/word-challenge";
import type { ShowToast } from "@/features/high-score/machines/high-score";
import type { RuntimeAtom } from "@/lib/runtime-client";

// Builds one game instance in dependency order: global machines, settings/high
// score, the run core, the hack store, and finally the derived atoms. Commands
// are late-bound through a provider because the protocol needs every send atom
// while the machines that write through it are built first; actions resolve the
// provider only when an event runs, after construction has finished.
// `showToast` is the app's toast sink: production passes the shared manager and
// the harness a no-op, so the machine module never imports the UI runtime.
// `wordChallengeDelays` is a test-only seam: it shrinks the reveal/reject windows
// so a scenario does not sleep through the real animation timings; production
// leaves it undefined and gets the machine defaults.
export const createGameState = (
  runtime: typeof RuntimeAtom,
  options: {
    readonly sessionId: Atom.Atom<string>;
    readonly showToast: ShowToast;
    readonly wordChallengeDelays?: WordChallengeDelays;
  }
) => {
  let commands: GameCommandsShape | undefined;
  const commandsProvider: GameCommandsProvider = () => {
    if (!commands) throw new Error("Game commands are not bound yet");
    return commands;
  };

  // Global machines: no peer deps
  const modal = makeModalState(runtime);
  const alert = makeAlertState(runtime);

  // Settings gate every run-core read; the toggle fans out through the
  // late-bound commands
  const gameSettings = makeGameSettingsState(runtime, { commands: commandsProvider });

  // High score shows its result through this instance's modal and toast sink
  const highScore = makeHighScoreState(runtime, { modalSend: modal.modalMachineSendAtom, showToast: options.showToast });

  // Telemetry reads the app session and this instance's language at track time
  const telemetryAttributes = makeTelemetryAttributes({
    sessionId: options.sessionId,
    solutionsLanguage: gameSettings.gameSettingsSolutionsLanguageAtom,
  });

  // Run session is the run core's hub
  const runSession = makeRunSessionState(runtime, {
    settingsSolutionsLanguage: gameSettings.gameSettingsSolutionsLanguageAtom,
    highScoreSend: highScore.highScoreMachineSendAtom,
    commands: commandsProvider,
    telemetryAttributes,
  });

  // The word challenge reports to the run session and reads its context for telemetry
  const wordChallenge = makeWordChallengeState(
    runtime,
    {
      runSessionSnapshot: runSession.runSessionMachineAtom,
      runSessionSend: runSession.runSessionMachineSendAtom,
      telemetryAttributes,
    },
    options.wordChallengeDelays
  );

  // Game data and word metadata read the instance settings
  const gameData = makeGameDataState(runtime, {
    settingsSolutionsLanguage: gameSettings.gameSettingsSolutionsLanguageAtom,
    commands: commandsProvider,
  });
  const wordMeta = makeWordMetaState(runtime, { settingsSolutionsLanguage: gameSettings.gameSettingsSolutionsLanguageAtom });

  // Input forwarding is wired to this instance's word challenge
  const keyboard = makeKeyboardState(runtime, { wordChallengeSend: wordChallenge.wordChallengeMachineSendAtom });

  // The hack store writes the instance peers and reads the puzzle's current state
  const overdriveHacks = makeOverdriveHacksState(runtime, {
    keyboardSend: keyboard.keyboardMachineSendAtom,
    runSessionSend: runSession.runSessionMachineSendAtom,
    modalSend: modal.modalMachineSendAtom,
    runSessionRunScore: runSession.runSessionRunScoreAtom,
    theSecretWord: wordChallenge.wordChallengeTheSecretWordAtom,
    wordleGuesses: wordChallenge.wordChallengeWordleGuessesAtom,
    keypad: gameData.gameDataKeypadAtom,
    theRiddle: wordMeta.wordMetaTheRiddleAtom,
    wordDefinition: wordMeta.wordMetaWordDefinitionAtom,
    settingsSolutionsLanguage: gameSettings.gameSettingsSolutionsLanguageAtom,
    wordChallengeKeypadColors: wordChallenge.wordChallengeKeypadColorsAtom,
    wordChallengeWordleGrid: wordChallenge.wordChallengeWordleGridAtom,
  });

  // Derived atoms span the finished base machines
  const confirmForfeitRunAtom = makeConfirmForfeitRunAtom({
    runSessionSend: runSession.runSessionMachineSendAtom,
    wordChallengeSnapshot: wordChallenge.wordChallengeMachineAtom,
  });
  const runActionAtom = makeRunActionAtom({
    runSessionMachineSnapshot: runSession.runSessionMachineAtom,
    wordChallengeMachineSnapshot: wordChallenge.wordChallengeMachineAtom,
    gameDataMachineSnapshot: gameData.gameDataMachineAtom,
  });
  const overdriveHacksCanApplyHackAtom = makeOverdriveHacksCanApplyHackAtom({
    runSessionMachineSnapshot: runSession.runSessionMachineAtom,
    runSessionRunScore: runSession.runSessionRunScoreAtom,
  });

  // Every send exists now, so the protocol can be bound; actions that resolved
  // the provider earlier would have thrown, and none run before the root returns
  commands = makeGameCommands({
    modalSend: modal.modalMachineSendAtom,
    gameDataSend: gameData.gameDataMachineSendAtom,
    wordChallengeSend: wordChallenge.wordChallengeMachineSendAtom,
    runSessionSend: runSession.runSessionMachineSendAtom,
    wordMetaSend: wordMeta.wordMetaMachineSendAtom,
    overdriveHacksSend: overdriveHacks.overdriveHacksMachineSendAtom,
  });

  return {
    modalMachineAtom: modal.modalMachineAtom,
    modalMachineSendAtom: modal.modalMachineSendAtom,
    modalIsOpenAtom: modal.modalIsOpenAtom,
    alertMachineAtom: alert.alertMachineAtom,
    alertMachineSendAtom: alert.alertMachineSendAtom,
    alertIsForfeitRunAtom: alert.alertIsForfeitRunAtom,
    ...gameSettings,
    ...highScore,
    ...runSession,
    confirmForfeitRunAtom,
    ...wordChallenge,
    ...gameData,
    ...wordMeta,
    ...keyboard,
    ...overdriveHacks,
    runActionAtom,
    overdriveHacksCanApplyHackAtom,
    commands,
  };
};
