// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";

// types
import type { EventFromLogic } from "xstate";
import type { ActionImplementations } from "@/lib/machine-setup";
import type { modalMachine } from "@/machines/modal";
import type { makeKeyboardMachine } from "@/features/game/machines/keyboard";
import type { makeRunSessionMachine } from "@/features/game/machines/run-session";
import type { Actions } from "./models";

// constants
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

// A completed hack writes to three peers: the keyboard (block list), the run
// session (the charge), and the modal (the override result). All three are
// injected, so the machine module has no state imports and a composition root
// can point one game instance's hacks at that instance.
// The write-only projections of the three send atoms: the actions only ever
// write events, so the read type is `unknown`
type KeyboardSend = Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeKeyboardMachine>>>;
type RunSessionSend = Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>;
type ModalSend = Atom.Writable<unknown, EventFromLogic<typeof modalMachine>>;

export interface OverdriveHacksActionsDeps {
  readonly keyboardSend: KeyboardSend;
  readonly runSessionSend: RunSessionSend;
  readonly modalSend: ModalSend;
}

export const makeOverdriveHacksActions = (deps: OverdriveHacksActionsDeps): ActionImplementations<typeof Actions> => ({
  // The keyboard machine owns key filtering; the overdrive hacks only tell it which letters are currently nuked
  syncBlockedLetters: ({ blockedLetters }) => Atom.set(deps.keyboardSend, { type: "blockedLettersChanged", blockedLetters }),

  // Charging the run score is the machine's consequence of a produced hack result; the actors only compute
  chargeHack: ({ overdriveHackId }) => Atom.set(deps.runSessionSend, { type: "runScoreSpent", amount: OVERDRIVE_HACK_COST(overdriveHackId) }),

  // A failed override still opens the modal, which has its own "unavailable" state
  onOverrideHackApplied: () => Atom.set(deps.modalSend, { type: "opened", modalType: "override-hack" }),

  logHackFailure: ({ hackId, error }) => Effect.logError(`[OVERDRIVE HACK FAILED]: ${hackId}`, error),
});
