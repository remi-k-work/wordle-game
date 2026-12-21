// services, features, and other libraries
import { Context } from "effect";

// types
import type { Atom } from "effect/reactivity";
import type { GameSettings } from "./models";

// The settings peer exposes only the persisted language other machines read
export class GameSettingsPeer extends Context.Service<GameSettingsPeer, { readonly solutionsLanguage: Atom.Atom<GameSettings["solutionsLanguage"]> }>()(
  "GameSettingsPeer"
) {}
