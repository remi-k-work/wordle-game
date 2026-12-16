// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";

// types
import type { EventFromLogic } from "xstate";
import type { GameCommandsShape } from "@/features/game/machines/protocol";
import type { modalMachine } from "@/machines/modal";
import type { makeGameDataMachine } from "@/features/game/machines/game-data";
import type { makeWordChallengeMachine } from "@/features/game/machines/word-challenge";
import type { makeRunSessionMachine } from "@/features/game/machines/run-session";
import type { makeWordMetaMachine } from "@/features/game/machines/word-meta";
import type { makeOverdriveHacksMachine } from "@/features/overdrive-hacks/machines/overdrive-hacks";

// The instance's send atoms, one per machine the protocol fans out to. The read
// type is `unknown` because the commands only ever write events.
export interface GameCommandsDeps {
  readonly modalSend: Atom.Writable<unknown, EventFromLogic<typeof modalMachine>>;
  readonly gameDataSend: Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeGameDataMachine>>>;
  readonly wordChallengeSend: Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeWordChallengeMachine>>>;
  readonly runSessionSend: Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>;
  readonly wordMetaSend: Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeWordMetaMachine>>>;
  readonly overdriveHacksSend: Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeOverdriveHacksMachine>>>;
}

// The single place the cross-machine protocol lives: each command is an Effect
// that fans an event out to the feature machines and the global modal, so "what
// starting a run / ending a word / changing language means" cannot drift between
// callers. The root builds this once every send atom exists; the machine actions
// resolve it through their provider when the event runs.
export const makeGameCommands = (deps: GameCommandsDeps): GameCommandsShape => ({
  // A word is requested both when a run starts and between words: close any open modal and ask game-data to pick the next word
  requestNextWord: Effect.all([Atom.set(deps.modalSend, { type: "closed" }), Atom.set(deps.gameDataSend, { type: "nextWordRequested" })], {
    discard: true,
  }),

  // A word ended (won or lost): stop the overdrive hacks and show the status modal
  endPuzzle: Effect.all([Atom.set(deps.overdriveHacksSend, { type: "puzzleEnded" }), Atom.set(deps.modalSend, { type: "opened", modalType: "status" })], {
    discard: true,
  }),

  // The active run is forfeited: abandon the word challenge, stop the overdrive hacks, and show the status modal
  forfeitRun: Effect.all(
    [
      Atom.set(deps.wordChallengeSend, { type: "runForfeited" }),
      Atom.set(deps.overdriveHacksSend, { type: "puzzleEnded" }),
      Atom.set(deps.modalSend, { type: "opened", modalType: "status" }),
    ],
    { discard: true }
  ),

  // A language change abandons every in-flight feature machine and reloads the game data for the new language
  applySolutionsLanguage: ({ solutionsLanguage }) =>
    Effect.all(
      [
        Atom.set(deps.runSessionSend, { type: "solutionsLanguageChanged" }),
        Atom.set(deps.wordChallengeSend, { type: "solutionsLanguageChanged" }),
        Atom.set(deps.overdriveHacksSend, { type: "solutionsLanguageChanged" }),
        Atom.set(deps.wordMetaSend, { type: "resetRequested" }),
        Atom.set(deps.gameDataSend, { type: "solutionsLanguageChanged", solutionsLanguage }),
      ],
      { discard: true }
    ),

  // A new secret word was picked: start the puzzle in the word challenge, the overdrive hacks, and the word metadata
  publishSecretWord: ({ theSecretWord }) =>
    Effect.all(
      [
        Atom.set(deps.wordMetaSend, { type: "secretWordPicked", theSecretWord }),
        Atom.set(deps.wordChallengeSend, { type: "secretWordPicked", theSecretWord }),
        Atom.set(deps.overdriveHacksSend, { type: "puzzleStarted" }),
      ],
      { discard: true }
    ),

  // The dictionary finished loading for the current language (no word yet — idle)
  publishGameData: ({ dictionary }) => Atom.set(deps.wordChallengeSend, { type: "gameDataLoaded", dictionary }),
});
