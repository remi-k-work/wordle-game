// services, features, and other libraries
import { Effect } from "effect";
import { resolveGameCommands } from "@/features/game/state/commands";

// types
import type { ActionImplementations } from "@/lib/machine-setup";
import type { GameCommandsShape } from "@/features/game/state/commands";
import type { Actions } from "./models";

// The fan-outs are cross-machine commands. Production keeps the default protocol
// (see `resolveGameCommands`); a composition root injects one game instance's
// commands so the fan-outs only touch that instance's machines
export interface GameDataActionsDeps {
  readonly commands?: GameCommandsShape;
}

export const makeGameDataActions = (deps: GameDataActionsDeps): ActionImplementations<typeof Actions> => ({
  onSecretWordSelected: ({ theSecretWord }) =>
    Effect.flatMap(resolveGameCommands(deps.commands), (commands) =>
      Effect.all(
        [
          // *** TEST CODE ***
          // *** TEST CODE ***
          // *** TEST CODE ***
          Effect.log(`The Secret Word: ${theSecretWord}`),
          // *** TEST CODE ***
          // *** TEST CODE ***
          // *** TEST CODE ***

          commands.publishSecretWord({ theSecretWord }),
        ],
        { discard: true }
      )
    ),

  // Notify the word challenge machine that game data is ready (no word yet — idle state)
  onGameDataLoaded: ({ dictionary }) => Effect.flatMap(resolveGameCommands(deps.commands), (commands) => commands.publishGameData({ dictionary })),

  // Log which operation failed and why; the operation travels with the failure state's input, so a retry can target exactly that operation
  onGameDataFailed: ({ operation, error }) => Effect.logError(`[GAME DATA FAILED]: ${operation}`, error),
});
