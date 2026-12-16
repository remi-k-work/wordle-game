// services, features, and other libraries
import { Atom } from "effect/reactivity";
import { createActorAtoms } from "@xstate/effect/atom";
import { makeWordMetaMachine } from "@/features/game/machines/word-meta";
import { createMachineState } from "@/lib/machine-atoms";

// types
import type { WordMetaDeps } from "@/features/game/machines/word-meta";
import type { RuntimeAtom } from "@/lib/runtime-client";

// The metadata actors read one instance's settings selector (see `WordMetaDeps`)
export const makeWordMetaState = (runtime: typeof RuntimeAtom, deps: WordMetaDeps) => {
  const machine = makeWordMetaMachine(deps);
  const wordMetaMachineBag = createActorAtoms(runtime, machine);
  const { snapshot: wordMetaMachineAtom, send: wordMetaMachineSendAtom } = createMachineState(machine, wordMetaMachineBag);

  // Specialized selectors for granular state access and optimized re-renders
  const wordMetaTheRiddleAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.theRiddle));
  const wordMetaWordDefinitionAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.wordDefinition));
  const wordMetaTheRiddleAudioAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.theRiddleAudio));
  const wordMetaWordDefinitionAudioAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.wordDefinitionAudio));
  const wordMetaIsAwaitingAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("awaitingTheSecretWord")));
  const wordMetaIsLoadingAtom = wordMetaMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("loading")));

  return {
    wordMetaMachineAtom,
    wordMetaMachineSendAtom,
    wordMetaTheRiddleAtom,
    wordMetaWordDefinitionAtom,
    wordMetaTheRiddleAudioAtom,
    wordMetaWordDefinitionAudioAtom,
    wordMetaIsAwaitingAtom,
    wordMetaIsLoadingAtom,
  };
};
