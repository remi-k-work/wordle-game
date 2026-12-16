// types
import type { ActionImplementations } from "@/lib/machine-setup";
import type { GameCommandsProvider } from "@/features/game/machines/protocol";
import type { Actions } from "./models";

// The language-change fan-out is a cross-machine command, injected as a provider
// so the machine module has no state imports and the composition root supplies
// one game instance's commands
export interface GameSettingsDeps {
  readonly commands: GameCommandsProvider;
}

export const makeGameSettingsActions = (deps: GameSettingsDeps): ActionImplementations<typeof Actions> => ({
  onSolutionsLanguageToggled: ({ solutionsLanguage }) => deps.commands().applySolutionsLanguage({ solutionsLanguage }),
});
