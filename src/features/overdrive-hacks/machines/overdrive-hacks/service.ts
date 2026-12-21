// services, features, and other libraries
import { Context } from "effect";

// types
import type { Atom } from "effect/reactivity";
import type { Events } from "./models";

// The overdrive-hacks peer's narrow surface: other machines only send it events
export class OverdriveHacksPeer extends Context.Service<OverdriveHacksPeer, { readonly send: Atom.Writable<unknown, Events> }>()("OverdriveHacksPeer") {}
