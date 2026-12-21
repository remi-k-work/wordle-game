// services, features, and other libraries
import { Context } from "effect";

// types
import type { Atom } from "effect/reactivity";
import type { Events, WordChallenge } from "./models";

// The Word Challenge peer exposes its event sink and the state the hack actors read
export class WordChallengePeer extends Context.Service<
  WordChallengePeer,
  {
    readonly send: Atom.Writable<unknown, Events>;
    readonly theSecretWord: Atom.Atom<WordChallenge["theSecretWord"]>;
    readonly wordleGuesses: Atom.Atom<WordChallenge["wordleGuesses"]>;
  }
>()("WordChallengePeer") {}
