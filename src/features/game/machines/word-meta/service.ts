// services, features, and other libraries
import { Context } from "effect";

// types
import type { Atom } from "effect/reactivity";
import type { Events, WordMeta } from "./models";

// The word-meta peer exposes its event sink and the metadata the hack actors read
export class WordMetaPeer extends Context.Service<
  WordMetaPeer,
  {
    readonly send: Atom.Writable<unknown, Events>;
    readonly theRiddle: Atom.Atom<WordMeta["theRiddle"]>;
    readonly wordDefinition: Atom.Atom<WordMeta["wordDefinition"]>;
  }
>()("WordMetaPeer") {}
