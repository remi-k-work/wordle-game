// services, features, and other libraries
import { Atom } from "effect/reactivity";
import { createActorAtoms } from "@xstate/effect/atom";
import { alertMachine } from "@/machines/alert";
import { createMachineState } from "@/lib/machine-atoms";

// types
import type { RuntimeAtom } from "@/lib/runtime-client";

// constants
import { ALERT_FORFEIT_RUN_STATE } from "@/machines/alert/constants";

// The alert machine has no peer deps, so one instance is just its actor atoms on
// the given runtime; a composition root owns them so the game flow and the
// alert UI agree on one machine
export const makeAlertState = (runtime: typeof RuntimeAtom) => {
  const alertMachineBag = createActorAtoms(runtime, alertMachine);
  const { snapshot: alertMachineAtom, send: alertMachineSendAtom } = createMachineState(alertMachine, alertMachineBag);

  // Specialized selectors for granular state access and optimized re-renders
  const alertIsForfeitRunAtom = alertMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches(ALERT_FORFEIT_RUN_STATE)));

  return { alertMachineAtom, alertMachineSendAtom, alertIsForfeitRunAtom };
};
