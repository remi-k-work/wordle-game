// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";

// types
import type { EventFromLogic } from "xstate";
import type { ActionImplementations } from "@/lib/machine-setup";
import type { modalMachine } from "@/machines/modal";
import type { makeWordChallengeMachine } from "@/features/game/machines/word-challenge";
import type { makeRunSessionMachine } from "@/features/game/machines/run-session";
import type { Actions } from "./models";

// constants
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

// A completed hack writes to three peers: the word challenge (block list), the run
// session (the charge), and the modal (the override result). All three are
// injected, so the machine module has no state imports and a composition root
// can point one game instance's hacks at that instance.
// The write-only projections of the three send atoms: the actions only ever
// write events, so the read type is `unknown`
type WordChallengeSend = Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeWordChallengeMachine>>>;
type RunSessionSend = Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>;
type ModalSend = Atom.Writable<unknown, EventFromLogic<typeof modalMachine>>;

export interface OverdriveHacksActionsDeps {
  readonly wordChallengeSend: WordChallengeSend;
  readonly runSessionSend: RunSessionSend;
  readonly modalSend: ModalSend;
}

export const makeOverdriveHacksActions = (deps: OverdriveHacksActionsDeps): ActionImplementations<typeof Actions> => ({
  // The word challenge owns key filtering; overdrive hacks only notify it which letters are currently nuked
  syncBlockedLetters: ({ blockedLetters }) => Atom.set(deps.wordChallengeSend, { type: "blockedLettersChanged", blockedLetters }),

  // Charging the run score is the machine's consequence of a produced hack result; the actors only compute
  chargeHack: ({ overdriveHackId }) => Atom.set(deps.runSessionSend, { type: "runScoreSpent", amount: OVERDRIVE_HACK_COST(overdriveHackId) }),

  // A failed override still opens the modal, which has its own "unavailable" state
  onOverrideHackApplied: () => Atom.set(deps.modalSend, { type: "opened", modalType: "override-hack" }),

  logHackFailure: ({ hackId, error }) => Effect.logError(`[OVERDRIVE HACK FAILED]: ${hackId}`, error),
});
