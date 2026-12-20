// services, features, and other libraries
import { Effect } from "effect";

// types
import type { ActionImplementations } from "@/lib/machine-setup";
import type { GameCommandsProvider } from "@/features/game/machines/protocol";
import type { Actions } from "./models";

// The fan-outs are cross-machine commands, injected as a provider so the machine
// module has no state imports and the composition root supplies one game
// instance's commands
export interface GameDataActionsDeps {
  readonly commands: GameCommandsProvider;
}

export const makeGameDataActions = (deps: GameDataActionsDeps): ActionImplementations<typeof Actions> => ({
  onSecretWordSelected: ({ theSecretWord }) =>
    Effect.all(
      [
        // *** TEST CODE ***
        // *** TEST CODE ***
        // *** TEST CODE ***
        Effect.log(`The Secret Word: ${theSecretWord}`),
        // *** TEST CODE ***
        // *** TEST CODE ***
        // *** TEST CODE ***

        deps.commands().publishSecretWord({ theSecretWord }),
      ],
      { discard: true }
    ),

  // Notify the word challenge machine that game data is ready (no word yet — idle state)
  onGameDataLoaded: ({ dictionary }) => deps.commands().publishGameData({ dictionary }),

  // Log which operation failed and why; the operation travels with the failure state's input, so a retry can target exactly that operation
  onGameDataFailed: ({ operation, error }) => Effect.logError(`[GAME DATA FAILED]: ${operation}`, error),
});
