// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { createActorAtoms } from "@xstate/effect/atom";
import { createMachineState } from "@/lib/machine-atoms";
import { alertMachine } from "@/machines/alert";
import { modalMachine } from "@/machines/modal";
import { makeGameCommands } from "@/features/game/state/factories/commands";
import { makeGameDataMachine } from "@/features/game/machines/game-data";
import { makeKeyboardMachine } from "@/features/game/machines/keyboard";
import { makeConfirmForfeitRunAtom, makeRunSessionState } from "@/features/game/state/factories/run-session";
import { makeRunActionAtom } from "@/features/game/state/factories/run-action";
import { makeWordChallengeState } from "@/features/game/state/factories/word-challenge";
import { makeWordMetaMachine } from "@/features/game/machines/word-meta";
import { makeOverdriveHacksState } from "@/features/overdrive-hacks/state/factories/overdrive-hacks";
import { makeGameSettingsState } from "@/features/settings/state/factories/game-settings";
import { makeHighScoreMachine } from "@/features/high-score/machines/high-score";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { makeTelemetryAttributes } from "@/features/telemetry/state/telemetry-attributes";

// types
import type { GameCommandsProvider, GameCommandsShape } from "@/features/game/machines/protocol";
import type { WordChallengeDelays } from "@/features/game/machines/word-challenge";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { OverdriveHackId } from "@/features/overdrive-hacks/domain/models";
import type { ShowToast } from "@/features/high-score/machines/high-score";
import type { ModalType } from "@/machines/modal/models";
import type { RuntimeAtom } from "@/lib/runtime-client";

// constants
import { ALERT_FORFEIT_RUN_STATE } from "@/machines/alert/constants";
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

type GameDataPhase = "loading" | "failure" | "ready";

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
  const { snapshot: modalMachineAtom, send: modalMachineSendAtom } = createMachineState(modalMachine, createActorAtoms(runtime, modalMachine));
  const modalIsOpenAtom = Atom.family((modalType: ModalType) => modalMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches(modalType))));

  const { snapshot: alertMachineAtom, send: alertMachineSendAtom } = createMachineState(alertMachine, createActorAtoms(runtime, alertMachine));
  const alertIsForfeitRunAtom = alertMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches(ALERT_FORFEIT_RUN_STATE)));

  // Settings gate every run-core read; the toggle fans out through the
  // late-bound commands
  const gameSettings = makeGameSettingsState(runtime, { commands: commandsProvider });

  // High score shows its result through this instance's modal and toast sink
  const highScoreMachine = makeHighScoreMachine({ modalSend: modalMachineSendAtom, showToast: options.showToast });
  const { snapshot: highScoreMachineAtom, send: highScoreMachineSendAtom } = createMachineState(highScoreMachine, createActorAtoms(runtime, highScoreMachine));
  const highScoreNewHighScoreIdAtom = highScoreMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.newHighScoreId));
  const highScoreIsSubmittingAtom = highScoreMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("submitting")));
  const highScoreIsFormVisibleAtom = highScoreMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("form") || snapshot.matches("submitting")));
  const top10HighScoresAtom = Atom.family((solutionsLanguage: SolutionsLanguage) =>
    runtime.atom(Effect.flatMap(RpcHighScoreClient, ({ top10HighScores }) => top10HighScores(solutionsLanguage))).pipe(Atom.setIdleTTL("5 minutes"))
  );

  // Telemetry reads the app session and this instance's language at track time
  const telemetryAttributes = makeTelemetryAttributes({
    sessionId: options.sessionId,
    solutionsLanguage: gameSettings.gameSettingsSolutionsLanguageAtom,
  });

  // Run session is the run core's hub
  const runSession = makeRunSessionState(runtime, {
    settingsSolutionsLanguage: gameSettings.gameSettingsSolutionsLanguageAtom,
    highScoreSend: highScoreMachineSendAtom,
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
  const gameDataMachine = makeGameDataMachine({ settingsSolutionsLanguage: gameSettings.gameSettingsSolutionsLanguageAtom, commands: commandsProvider });
  const { snapshot: gameDataMachineAtom, send: gameDataMachineSendAtom } = createMachineState(gameDataMachine, createActorAtoms(runtime, gameDataMachine));
  const gameDataKeypadAtom = gameDataMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.keypad));
  const gameDataPhaseAtom = gameDataMachineAtom.pipe(
    Atom.map((snapshot): GameDataPhase => (snapshot.matches("failure") ? "failure" : snapshot.matches("loading") ? "loading" : "ready"))
  );

  const wordMetaMachine = makeWordMetaMachine({ settingsSolutionsLanguage: gameSettings.gameSettingsSolutionsLanguageAtom });
  const { snapshot: wordMetaMachineAtom, send: wordMetaMachineSendAtom } = createMachineState(wordMetaMachine, createActorAtoms(runtime, wordMetaMachine));
  const wordMetaTheRiddleAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.theRiddle));
  const wordMetaWordDefinitionAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.wordDefinition));
  const wordMetaTheRiddleAudioAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.theRiddleAudio));
  const wordMetaWordDefinitionAudioAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.wordDefinitionAudio));
  const wordMetaIsAwaitingAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("awaitingTheSecretWord")));
  const wordMetaIsLoadingAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("loading")));

  // Input forwarding is wired to this instance's word challenge
  const keyboardMachine = makeKeyboardMachine({ wordChallengeSend: wordChallenge.wordChallengeMachineSendAtom });
  const { snapshot: keyboardMachineAtom, send: keyboardMachineSendAtom } = createMachineState(keyboardMachine, createActorAtoms(runtime, keyboardMachine));

  // The hack store writes the instance peers and reads the puzzle's current state
  const overdriveHacks = makeOverdriveHacksState(runtime, {
    keyboardSend: keyboardMachineSendAtom,
    runSessionSend: runSession.runSessionMachineSendAtom,
    modalSend: modalMachineSendAtom,
    runSessionRunScore: runSession.runSessionRunScoreAtom,
    theSecretWord: wordChallenge.wordChallengeTheSecretWordAtom,
    wordleGuesses: wordChallenge.wordChallengeWordleGuessesAtom,
    keypad: gameDataKeypadAtom,
    theRiddle: wordMetaTheRiddleAtom,
    wordDefinition: wordMetaWordDefinitionAtom,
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
    gameDataMachineSnapshot: gameDataMachineAtom,
  });
  const overdriveHacksCanApplyHackAtom = Atom.family((overdriveHackId: OverdriveHackId) =>
    Atom.make((get) => {
      const runSessionMachineSnapshot = get(runSession.runSessionMachineAtom);
      const runScore = get(runSession.runSessionRunScoreAtom);
      return runSessionMachineSnapshot.matches({ active: "playing" }) && runScore >= OVERDRIVE_HACK_COST(overdriveHackId);
    })
  );

  // Every send exists now, so the protocol can be bound; actions that resolved
  // the provider earlier would have thrown, and none run before the root returns
  commands = makeGameCommands({
    modalSend: modalMachineSendAtom,
    gameDataSend: gameDataMachineSendAtom,
    wordChallengeSend: wordChallenge.wordChallengeMachineSendAtom,
    runSessionSend: runSession.runSessionMachineSendAtom,
    wordMetaSend: wordMetaMachineSendAtom,
    overdriveHacksSend: overdriveHacks.overdriveHacksMachineSendAtom,
  });

  return {
    modalMachineAtom,
    modalMachineSendAtom,
    modalIsOpenAtom,
    alertMachineAtom,
    alertMachineSendAtom,
    alertIsForfeitRunAtom,
    ...gameSettings,
    highScoreMachineAtom,
    highScoreMachineSendAtom,
    highScoreNewHighScoreIdAtom,
    highScoreIsSubmittingAtom,
    highScoreIsFormVisibleAtom,
    top10HighScoresAtom,
    ...runSession,
    confirmForfeitRunAtom,
    ...wordChallenge,
    gameDataMachineAtom,
    gameDataMachineSendAtom,
    gameDataKeypadAtom,
    gameDataPhaseAtom,
    wordMetaMachineAtom,
    wordMetaMachineSendAtom,
    wordMetaTheRiddleAtom,
    wordMetaWordDefinitionAtom,
    wordMetaTheRiddleAudioAtom,
    wordMetaWordDefinitionAudioAtom,
    wordMetaIsAwaitingAtom,
    wordMetaIsLoadingAtom,
    keyboardMachineAtom,
    keyboardMachineSendAtom,
    ...overdriveHacks,
    runActionAtom,
    overdriveHacksCanApplyHackAtom,
    commands,
  };
};
