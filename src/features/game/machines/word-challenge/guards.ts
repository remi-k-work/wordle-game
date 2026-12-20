// services, features, and other libraries
import { Array, Option } from "effect";
import { canSubmitGuess } from "@/features/game/domain/validators";

// types
import type { AfterEvent } from "xstate";
import type { GuardArgs } from "@/lib/machine-setup";
import type { Events, WordChallenge } from "./models";

// constants
import { MAX_TURNS } from "@/features/game/domain/constants";
import { EMPTY_DICTIONARY } from "./constants";

type Args = GuardArgs<WordChallenge, Events>;

// Guards reached from an `after` transition also see XState's reserved after-event
type AfterArgs = GuardArgs<WordChallenge, Events | AfterEvent>;

// The physical-key rules (enter/backspace/letter) are not guards here: the
// `keyPressed` transitions classify the key once with `classifyKey` and dispatch
// on the result, so a per-key guard would only re-classify the same key
export const guards = {
  isValidWord: ({ context }: Args) =>
    canSubmitGuess(
      context.currentGuessWord,
      context.currentTurn,
      context.wordleGuesses,
      Option.getOrElse(context.dictionary, () => EMPTY_DICTIONARY)
    ),

  // Do we have a winner? When the player correctly guesses the secret word, we have a winner
  // Only true when both the secret word and the last guess are present and equal
  isGameWon: ({ context }: AfterArgs) =>
    Option.exists(Option.all([context.theSecretWord, Array.last(context.wordleGuesses)]), ([secret, last]) => secret === last),

  // Do we have a loser? When the player runs out of turns, we have a loser
  isGameLost: ({ context }: AfterArgs) => context.currentTurn > MAX_TURNS,
};
