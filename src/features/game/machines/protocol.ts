// services, features, and other libraries
import { Context } from "effect";

// types
import type { Effect } from "effect";
import type { AtomRegistry } from "effect/reactivity";
import type { GameData } from "@/features/game/machines/game-data/models";
import type { SolutionsLanguage, TheSecretWord } from "@/features/game/domain/models";

// The cross-machine protocol: commands fan out to machines, with the shape declared here so machine modules import no state module
export class GameCommands extends Context.Service<
  GameCommands,
  {
    readonly requestNextWord: Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
    readonly endPuzzle: Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
    readonly forfeitRun: Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
    readonly applySolutionsLanguage: (input: { readonly solutionsLanguage: SolutionsLanguage }) => Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
    readonly publishSecretWord: (input: { readonly theSecretWord: TheSecretWord }) => Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
    readonly publishGameData: (input: { readonly dictionary: GameData["dictionary"] }) => Effect.Effect<void, never, AtomRegistry.AtomRegistry>;
  }
>()("GameCommands") {}
