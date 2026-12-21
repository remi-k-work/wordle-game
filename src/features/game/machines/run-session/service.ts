// services, features, and other libraries
import { Context } from "effect";

// types
import type { Atom } from "effect/reactivity";
import type { Option } from "effect";
import type { Events, RunResult, RunSession } from "./models";

// The run-session peer exposes its event sink, the context other machines read, and the run result it owns
export class RunSessionPeer extends Context.Service<
  RunSessionPeer,
  {
    readonly send: Atom.Writable<unknown, Events>;
    readonly context: Atom.Atom<RunSession>;
    readonly runResult: Atom.Writable<Option.Option<RunResult>, Option.Option<RunResult>>;
  }
>()("RunSessionPeer") {}
