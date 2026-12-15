// services, features, and other libraries
import { Effect } from "effect";
import { resolveGameCommands } from "@/features/game/state/commands";

// types
import type { ActionImplementations } from "@/lib/machine-setup";
import type { GameCommandsShape } from "@/features/game/state/commands";
import type { Actions } from "./models";

// The language-change fan-out is a cross-machine command. Production keeps the
// default protocol (see `resolveGameCommands`); a composition root injects one
// game instance's commands so the toggle only touches that instance's machines
export interface GameSettingsDeps {
  readonly commands?: GameCommandsShape;
}

export const makeGameSettingsActions = (deps: GameSettingsDeps): ActionImplementations<typeof Actions> => ({
  onSolutionsLanguageToggled: ({ solutionsLanguage }) =>
    Effect.flatMap(resolveGameCommands(deps.commands), (commands) => commands.applySolutionsLanguage({ solutionsLanguage })),
});
