// services, features, and other libraries
import { Context } from "effect";

// types
import type { Atom } from "effect/reactivity";
import type { Events, GameData } from "./models";

// The game-data peer exposes its event sink and the loaded keypad
export class GameDataPeer extends Context.Service<
  GameDataPeer,
  {
    readonly send: Atom.Writable<unknown, Events>;
    readonly keypad: Atom.Atom<GameData["keypad"]>;
  }
>()("GameDataPeer") {}
