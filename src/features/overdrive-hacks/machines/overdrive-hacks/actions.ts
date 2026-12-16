// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { keyboardMachineSendAtom } from "@/features/game/state/keyboard";
import { runSessionMachineSendAtom } from "@/features/game/state/run-session";
import { modalMachineSendAtom } from "@/state/modal";

// types
import type { EventFromLogic } from "xstate";
import type { ActionImplementations } from "@/lib/machine-setup";
import type { modalMachine } from "@/machines/modal";
import type { makeKeyboardMachine } from "@/features/game/machines/keyboard";
import type { runSessionMachine } from "@/features/game/machines/run-session";
import type { Actions } from "./models";

// constants
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

// The write-only projections of the three send atoms: the actions only ever
// write events, so the read type is `unknown`
type KeyboardSend = Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeKeyboardMachine>>>;
type RunSessionSend = Atom.Writable<unknown, EventFromLogic<typeof runSessionMachine>>;
type ModalSend = Atom.Writable<unknown, EventFromLogic<typeof modalMachine>>;

// A completed hack writes to three peers: the keyboard (block list), the run
// session (the charge), and the modal (the override result). All three are
// injected so a composition root can point one game instance's hacks at that
// instance. Production keeps the module-scope atoms, resolved when an action runs
// because those state modules import back into this one and would otherwise be
// seen mid-evaluation (see the cycle note in `commands.ts`)
export interface OverdriveHacksActionsDeps {
  readonly keyboardSend?: KeyboardSend;
  readonly runSessionSend?: RunSessionSend;
  readonly modalSend?: ModalSend;
}

export const makeOverdriveHacksActions = (deps: OverdriveHacksActionsDeps): ActionImplementations<typeof Actions> => ({
  // The keyboard machine owns key filtering; the overdrive hacks only tell it which letters are currently nuked
  syncBlockedLetters: ({ blockedLetters }) => {
    const keyboardSend: KeyboardSend = deps.keyboardSend ?? keyboardMachineSendAtom;
    return Atom.set(keyboardSend, { type: "blockedLettersChanged", blockedLetters });
  },

  // Charging the run score is the machine's consequence of a produced hack result; the actors only compute
  chargeHack: ({ overdriveHackId }) => {
    const runSessionSend: RunSessionSend = deps.runSessionSend ?? runSessionMachineSendAtom;
    return Atom.set(runSessionSend, { type: "runScoreSpent", amount: OVERDRIVE_HACK_COST(overdriveHackId) });
  },

  // A failed override still opens the modal, which has its own "unavailable" state
  onOverrideHackApplied: () => {
    const modalSend: ModalSend = deps.modalSend ?? modalMachineSendAtom;
    return Atom.set(modalSend, { type: "opened", modalType: "override-hack" });
  },

  logHackFailure: ({ hackId, error }) => Effect.logError(`[OVERDRIVE HACK FAILED]: ${hackId}`, error),
});
