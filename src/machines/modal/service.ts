// services, features, and other libraries
import { Context } from "effect";

// types
import type { Atom } from "effect/reactivity";
import type { Events } from "./models";

// The modal's narrow peer surface: other machines only ever send it events
export class ModalPeer extends Context.Service<ModalPeer, { readonly send: Atom.Writable<unknown, Events> }>()("ModalPeer") {}
