// services, features, and other libraries
import { Atom } from "effect/reactivity";
import { createActorAtoms } from "@xstate/effect/atom";
import { makeGameDataMachine } from "@/features/game/machines/game-data";
import { createMachineState } from "@/lib/machine-atoms";

// types
import type { GameDataDeps } from "@/features/game/machines/game-data";
import type { RuntimeAtom } from "@/lib/runtime-client";

type GameDataPhase = "loading" | "failure" | "ready";

// The loader reads one instance's settings selector and fans out through that
// instance's commands (see `GameDataDeps`)
export const makeGameDataState = (runtime: typeof RuntimeAtom, deps: GameDataDeps) => {
  const machine = makeGameDataMachine(deps);
  const gameDataMachineBag = createActorAtoms(runtime, machine);
  const { snapshot: gameDataMachineAtom, send: gameDataMachineSendAtom } = createMachineState(machine, gameDataMachineBag);

  // Specialized selectors for granular state access and optimized re-renders
  const gameDataKeypadAtom = gameDataMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.keypad));

  // The route's phase, as a 3-value string: it suppresses atom notifications the
  // same way `RunAction` does, and `selectingWord` reads as `ready` so the board
  // does not flash a skeleton between words
  const gameDataPhaseAtom = gameDataMachineAtom.pipe(
    Atom.map((snapshot): GameDataPhase => (snapshot.matches("failure") ? "failure" : snapshot.matches("loading") ? "loading" : "ready"))
  );

  return { gameDataMachineAtom, gameDataMachineSendAtom, gameDataKeypadAtom, gameDataPhaseAtom };
};
