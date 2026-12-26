// services, features, and other libraries
import { Effect, Layer, Schema } from "effect";
import { Atom } from "effect/reactivity";
import { createActorAtoms } from "@xstate/effect/atom";
import { createMachineState } from "@/lib/machine-atoms";
import { alertMachine } from "@/machines/alert";
import { modalMachine } from "@/machines/modal";
import { ModalPeer } from "@/machines/modal/service";
import { makeGameCommands } from "@/features/game/state/factories/commands";
import { gameDataMachine } from "@/features/game/machines/game-data";
import { GameDataPeer } from "@/features/game/machines/game-data/service";
import { makeConfirmForfeitRunAtom, makeRunSessionState } from "@/features/game/state/factories/run-session";
import { RunSessionPeer } from "@/features/game/machines/run-session/service";
import { makeRunActionAtom } from "@/features/game/state/factories/run-action";
import { makeWordChallengeState } from "@/features/game/state/factories/word-challenge";
import { WordChallengePeer } from "@/features/game/machines/word-challenge/service";
import { wordMetaMachine } from "@/features/game/machines/word-meta";
import { WordMetaPeer } from "@/features/game/machines/word-meta/service";
import { makeOverdriveHacksState } from "@/features/overdrive-hacks/state/factories/overdrive-hacks";
import { OverdriveHacksPeer } from "@/features/overdrive-hacks/machines/overdrive-hacks/service";
import { makeGameSettingsState } from "@/features/settings/state/factories/game-settings";
import { GameSettingsPeer } from "@/features/settings/machines/game-settings/service";
import { highScoreMachine } from "@/features/high-score/machines/high-score";
import { HighScorePeer } from "@/features/high-score/machines/high-score/service";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { makeGameTelemetryLayer } from "@/features/telemetry/state/telemetry-attributes";
import { Toast } from "@/services/toast";

// types
import type { Context } from "effect";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { OverdriveHackId } from "@/features/overdrive-hacks/domain/models";
import type { ShowToast } from "@/services/toast";
import type { ModalType } from "@/machines/modal/models";
import type { RuntimeAtom } from "@/lib/runtime-client";

// constants
import { ALERT_FORFEIT_RUN_STATE } from "@/machines/alert/constants";
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

type GameDataPhase = "loading" | "failure" | "ready";

// Each peer service carries that peer's data surface; the instance binds the records after creating the atoms.
interface PeerBindings {
  modal: Context.Service.Shape<typeof ModalPeer>;
  highScore: Context.Service.Shape<typeof HighScorePeer>;
  gameSettings: Context.Service.Shape<typeof GameSettingsPeer>;
  runSession: Context.Service.Shape<typeof RunSessionPeer>;
  wordChallenge: Context.Service.Shape<typeof WordChallengePeer>;
  gameData: Context.Service.Shape<typeof GameDataPeer>;
  wordMeta: Context.Service.Shape<typeof WordMetaPeer>;
  overdriveHacks: Context.Service.Shape<typeof OverdriveHacksPeer>;
}

type PeerKey = keyof PeerBindings;

// A peer layer was built before the instance bound its data surface — a composition-root
// wiring fault. Carries its own message because, unlike the codebase's other typed errors,
// this one is never logged at a call site: it surfaces as an unhandled defect
class UnboundPeerError extends Schema.TaggedError<UnboundPeerError, { readonly brand: unique symbol }>()("UnboundPeerError", {
  key: Schema.String,
  message: Schema.String,
}) {}

// Builds one game instance in dependency order
export const createGameState = (
  runtime: typeof RuntimeAtom,
  options: {
    readonly sessionId: Atom.Atom<string>;
    readonly showToast: ShowToast;
  }
) => {
  const peers: Partial<PeerBindings> = {};
  const requirePeer = <K extends PeerKey>(key: K): PeerBindings[K] => {
    const peer = peers[key];
    if (peer === undefined) throw new UnboundPeerError({ key, message: `Game instance peer "${key}" is not bound yet` });
    return peer;
  };

  const peerLayers = Layer.mergeAll(
    Layer.effect(
      ModalPeer,
      Effect.sync(() => requirePeer("modal"))
    ),
    Layer.effect(
      HighScorePeer,
      Effect.sync(() => requirePeer("highScore"))
    ),
    Layer.effect(
      GameSettingsPeer,
      Effect.sync(() => requirePeer("gameSettings"))
    ),
    Layer.effect(
      RunSessionPeer,
      Effect.sync(() => requirePeer("runSession"))
    ),
    Layer.effect(
      WordChallengePeer,
      Effect.sync(() => requirePeer("wordChallenge"))
    ),
    Layer.effect(
      GameDataPeer,
      Effect.sync(() => requirePeer("gameData"))
    ),
    Layer.effect(
      WordMetaPeer,
      Effect.sync(() => requirePeer("wordMeta"))
    ),
    Layer.effect(
      OverdriveHacksPeer,
      Effect.sync(() => requirePeer("overdriveHacks"))
    )
  );

  const gameLayer = Layer.mergeAll(
    peerLayers,
    makeGameCommands.pipe(Layer.provide(peerLayers)),
    makeGameTelemetryLayer(options.sessionId).pipe(Layer.provide(peerLayers)),
    Layer.succeed(Toast, { showToast: options.showToast })
  );

  // The game runtime builds this instance's peers over the base layer, sharing its services and memo map.
  const gameRuntime = runtime.factory((get) => gameLayer.pipe(Layer.provideMerge(get(runtime.layer))));

  // Global machines
  const { snapshot: modalMachineAtom, send: modalMachineSendAtom } = createMachineState(modalMachine, createActorAtoms(gameRuntime, modalMachine));
  const modalIsOpenAtom = Atom.family((modalType: ModalType) => modalMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches(modalType))));

  const { snapshot: alertMachineAtom, send: alertMachineSendAtom } = createMachineState(alertMachine, createActorAtoms(gameRuntime, alertMachine));
  const alertIsForfeitRunAtom = alertMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches(ALERT_FORFEIT_RUN_STATE)));

  // Settings gate every run-core read
  const gameSettings = makeGameSettingsState(gameRuntime);

  // High score shows its result through this instance's modal and toast sink
  const { snapshot: highScoreMachineAtom, send: highScoreMachineSendAtom } = createMachineState(
    highScoreMachine,
    createActorAtoms(gameRuntime, highScoreMachine)
  );
  const highScoreNewHighScoreIdAtom = highScoreMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.newHighScoreId));
  const highScoreIsSubmittingAtom = highScoreMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("submitting")));
  const highScoreIsFormVisibleAtom = highScoreMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("form") || snapshot.matches("submitting")));
  const top10HighScoresAtom = Atom.family((solutionsLanguage: SolutionsLanguage) =>
    gameRuntime.atom(Effect.flatMap(RpcHighScoreClient, ({ top10HighScores }) => top10HighScores(solutionsLanguage))).pipe(Atom.setIdleTTL("5 minutes"))
  );

  // Run session is the run core's hub
  const runSession = makeRunSessionState(gameRuntime);
  const runSessionContextAtom = runSession.runSessionMachineAtom.pipe(Atom.map((snapshot) => snapshot.context));

  // The word challenge reports to the run session and reads its context for telemetry
  const wordChallenge = makeWordChallengeState(gameRuntime);

  // Game data and word metadata read the instance settings
  const { snapshot: gameDataMachineAtom, send: gameDataMachineSendAtom } = createMachineState(gameDataMachine, createActorAtoms(gameRuntime, gameDataMachine));
  const gameDataKeypadAtom = gameDataMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.keypad));
  const gameDataPhaseAtom = gameDataMachineAtom.pipe(
    Atom.map((snapshot): GameDataPhase => (snapshot.matches("failure") ? "failure" : snapshot.matches("loading") ? "loading" : "ready"))
  );

  const { snapshot: wordMetaMachineAtom, send: wordMetaMachineSendAtom } = createMachineState(wordMetaMachine, createActorAtoms(gameRuntime, wordMetaMachine));
  const wordMetaTheRiddleAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.theRiddle));
  const wordMetaWordDefinitionAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.wordDefinition));
  const wordMetaTheRiddleAudioAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.theRiddleAudio));
  const wordMetaWordDefinitionAudioAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.wordDefinitionAudio));
  const wordMetaIsAwaitingAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("awaitingTheSecretWord")));
  const wordMetaIsLoadingAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("loading")));

  // The hack store derives presentation atoms from the puzzle's current state
  const overdriveHacks = makeOverdriveHacksState(gameRuntime, {
    runSessionRunScore: runSession.runSessionRunScoreAtom,
    wordChallengeKeypadColors: wordChallenge.wordChallengeKeypadColorsAtom,
    wordChallengeWordleGrid: wordChallenge.wordChallengeWordleGridAtom,
  });

  // Bind every peer's data surface after the atoms exist; actions resolve these services when the actor runs.
  peers.modal = { send: modalMachineSendAtom };
  peers.highScore = { send: highScoreMachineSendAtom };
  peers.gameSettings = { solutionsLanguage: gameSettings.gameSettingsSolutionsLanguageAtom };
  peers.runSession = { send: runSession.runSessionMachineSendAtom, context: runSessionContextAtom, runResult: runSession.runResultAtom };
  peers.wordChallenge = {
    send: wordChallenge.wordChallengeMachineSendAtom,
    theSecretWord: wordChallenge.wordChallengeTheSecretWordAtom,
    wordleGuesses: wordChallenge.wordChallengeWordleGuessesAtom,
  };
  peers.gameData = { send: gameDataMachineSendAtom, keypad: gameDataKeypadAtom };
  peers.wordMeta = { send: wordMetaMachineSendAtom, theRiddle: wordMetaTheRiddleAtom, wordDefinition: wordMetaWordDefinitionAtom };
  peers.overdriveHacks = { send: overdriveHacks.overdriveHacksMachineSendAtom };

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
    ...overdriveHacks,
    runActionAtom,
    overdriveHacksCanApplyHackAtom,
  };
};
