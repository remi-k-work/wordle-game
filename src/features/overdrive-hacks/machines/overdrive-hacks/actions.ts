// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { ModalPeer } from "@/machines/modal/service";
import { WordChallengePeer } from "@/features/game/machines/word-challenge/service";
import { RunSessionPeer } from "@/features/game/machines/run-session/service";

// types
import type { ActionImplementations } from "@/lib/machine-setup";
import type { Actions } from "./models";

// constants
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

export const actions: ActionImplementations<typeof Actions, WordChallengePeer | RunSessionPeer | ModalPeer> = {
  // The word challenge owns key filtering; overdrive hacks only notify it which letters are currently nuked
  syncBlockedLetters: ({ blockedLetters }) =>
    Effect.flatMap(WordChallengePeer, ({ send }) => Atom.set(send, { type: "blockedLettersChanged", blockedLetters })),

  // Charging the run score is the machine's consequence of a produced hack result; the actors only compute
  chargeHack: ({ overdriveHackId }) =>
    Effect.flatMap(RunSessionPeer, ({ send }) => Atom.set(send, { type: "runScoreSpent", amount: OVERDRIVE_HACK_COST(overdriveHackId) })),

  // A failed override still opens the modal, which has its own "unavailable" state
  onOverrideHackApplied: () => Effect.flatMap(ModalPeer, ({ send }) => Atom.set(send, { type: "opened", modalType: "override-hack" })),

  logHackFailure: ({ hackId, error }) => Effect.logError(`[OVERDRIVE HACK FAILED]: ${hackId}`, error),
};
