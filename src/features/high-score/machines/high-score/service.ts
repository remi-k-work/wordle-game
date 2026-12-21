// services, features, and other libraries
import { Context } from "effect";

// types
import type { Atom } from "effect/reactivity";
import type { Events } from "./models";

// The high-score peer's narrow surface: other machines only notify it a run finished
export class HighScorePeer extends Context.Service<HighScorePeer, { readonly send: Atom.Writable<unknown, Events> }>()("HighScorePeer") {}
