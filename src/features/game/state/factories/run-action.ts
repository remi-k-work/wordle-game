// services, features, and other libraries
import { Match } from "effect";
import { Atom } from "effect/reactivity";
import { taggedState } from "@xstate/effect";

// types
import type { SnapshotFrom } from "xstate";
import type { gameDataMachine } from "@/features/game/machines/game-data";
import type { runSessionMachine } from "@/features/game/machines/run-session";
import type { wordChallengeMachine } from "@/features/game/machines/word-challenge";

// Which action the flow button should offer; kept as a derived atom so the primitive result (a 4-value string) suppresses atom notifications
export type RunAction = "skeleton" | "next" | "start" | "forfeit";

export const makeRunActionAtom = (deps: {
  readonly runSessionMachineSnapshot: Atom.Atom<SnapshotFrom<typeof runSessionMachine>>;
  readonly wordChallengeMachineSnapshot: Atom.Atom<SnapshotFrom<typeof wordChallengeMachine>>;
  readonly gameDataMachineSnapshot: Atom.Atom<SnapshotFrom<typeof gameDataMachine>>;
}) =>
  Atom.make((get): RunAction => {
    const runSessionMachineSnapshot = get(deps.runSessionMachineSnapshot);
    const wordChallengeMachineSnapshot = get(deps.wordChallengeMachineSnapshot);
    const gameDataMachineSnapshot = get(deps.gameDataMachineSnapshot);

    // No word challenge can run until the dictionary and the first word exist
    if (
      wordChallengeMachineSnapshot.matches("awaitingGameData") ||
      gameDataMachineSnapshot.matches("loading") ||
      gameDataMachineSnapshot.matches("selectingWord") ||
      gameDataMachineSnapshot.matches("failure")
    )
      return "skeleton";

    return Match.valueTags(taggedState(runSessionMachineSnapshot), {
      classifying: (): RunAction => "skeleton",
      inactive: (): RunAction => "start",
      "active.betweenWords": (): RunAction => "next",
      "active.playing": (): RunAction => "forfeit",
    });
  });
