// services, features, and other libraries
import { Atom } from "effect/reactivity";
import { createActorAtoms } from "@xstate/effect/atom";
import { modalMachine } from "@/machines/modal";
import { createMachineState } from "@/lib/machine-atoms";

// types
import type { ModalType } from "@/machines/modal/models";
import type { RuntimeAtom } from "@/lib/runtime-client";

// The modal machine has no peer deps, so one instance is just its actor atoms on
// the given runtime; a composition root owns them so every feature it builds
// talks to the same modal
export const makeModalState = (runtime: typeof RuntimeAtom) => {
  const modalMachineBag = createActorAtoms(runtime, modalMachine);
  const { snapshot: modalMachineAtom, send: modalMachineSendAtom } = createMachineState(modalMachine, modalMachineBag);

  // Derived boolean family: subscribe to a single modal's visibility instead of the full snapshot
  const modalIsOpenAtom = Atom.family((modalType: ModalType) => modalMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches(modalType))));

  return { modalMachineAtom, modalMachineSendAtom, modalIsOpenAtom };
};
