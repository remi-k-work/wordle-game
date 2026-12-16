// services, features, and other libraries
import type { Effect } from "effect";

// types
import type { AtomRegistry } from "effect/reactivity";
import type { GameData } from "@/features/game/machines/game-data/models";
import type { SolutionsLanguage, TheSecretWord } from "@/features/game/domain/models";

// The cross-machine protocol: each command fans an event out to several feature
// machines and the global modal. The shape is a plain type with no runtime, so
// the machine modules depend on the seam without importing any state module.
export interface GameCommandsShape {
  readonly requestNextWord: Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
  readonly endPuzzle: Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
  readonly forfeitRun: Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
  readonly applySolutionsLanguage: (input: { readonly solutionsLanguage: SolutionsLanguage }) => Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
  readonly publishSecretWord: (input: { readonly theSecretWord: TheSecretWord }) => Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
  readonly publishGameData: (input: { readonly dictionary: GameData["dictionary"] }) => Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
}

// A provider rather than a value: the composition root builds the machines
// before the command implementations (the protocol needs every send atom, and
// those machines need the protocol), then binds the provider. Actions resolve it
// when they run, never during construction.
export type GameCommandsProvider = () => GameCommandsShape;
