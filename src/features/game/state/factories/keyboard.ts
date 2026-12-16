// services, features, and other libraries
import { createActorAtoms } from "@xstate/effect/atom";
import { makeKeyboardMachine } from "@/features/game/machines/keyboard";
import { createMachineState } from "@/lib/machine-atoms";

// types
import type { KeyboardDeps } from "@/features/game/machines/keyboard";
import type { RuntimeAtom } from "@/lib/runtime-client";

// The keyboard machine closes over one instance's word-challenge send atom, so a
// composition root builds the state pair after that send exists
export const makeKeyboardState = (runtime: typeof RuntimeAtom, deps: KeyboardDeps) => {
  const machine = makeKeyboardMachine(deps);
  const keyboardMachineBag = createActorAtoms(runtime, machine);
  const { snapshot: keyboardMachineAtom, send: keyboardMachineSendAtom } = createMachineState(machine, keyboardMachineBag);

  return { keyboardMachineAtom, keyboardMachineSendAtom };
};
