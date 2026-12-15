// services, features, and other libraries
import { createActorAtoms } from "@xstate/effect/atom";
import { RuntimeAtom } from "@/lib/runtime-client";
import { makeKeyboardMachine } from "@/features/game/machines/keyboard";
import { wordChallengeMachineSendAtom } from "@/features/game/state/word-challenge";
import { createMachineState } from "@/lib/machine-atoms";

// Production wires the keyboard to the module-scope word-challenge send atom;
// a composition root builds the same pair from one instance's atoms
const keyboardMachine = makeKeyboardMachine({ wordChallengeSend: wordChallengeMachineSendAtom });
const keyboardMachineBag = createActorAtoms(RuntimeAtom, keyboardMachine);
export const { snapshot: keyboardMachineAtom, send: keyboardMachineSendAtom } = createMachineState(keyboardMachine, keyboardMachineBag);
