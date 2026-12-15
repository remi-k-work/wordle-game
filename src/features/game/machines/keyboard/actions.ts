// services, features, and other libraries
import { Atom } from "effect/reactivity";

// types
import type { EventFromLogic } from "xstate";
import type { ActionImplementations } from "@/lib/machine-setup";
import type { wordChallengeMachine } from "@/features/game/machines/word-challenge";
import type { Actions } from "./models";

// The peer machine this keyboard forwards to, injected rather than imported so
// one game instance's keyboard writes to that instance's word challenge (the
// composition root wires production from the module-scope atom). The read type
// is `unknown` because the action only ever writes the event
export interface KeyboardDeps {
  readonly wordChallengeSend: Atom.Writable<unknown, EventFromLogic<typeof wordChallengeMachine>>;
}

export const makeKeyboardActions = (deps: KeyboardDeps): ActionImplementations<typeof Actions> => ({
  forwardKeyPress: ({ pressedKey }) => Atom.set(deps.wordChallengeSend, { type: "keyPressed", pressedKey }),
});
