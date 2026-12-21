// services, features, and other libraries
import { Effect } from "effect";
import { GameCommands } from "@/features/game/machines/protocol";

// types
import type { ActionImplementations } from "@/lib/machine-setup";
import type { Actions } from "./models";

export const actions: ActionImplementations<typeof Actions, GameCommands> = {
  onSolutionsLanguageToggled: ({ solutionsLanguage }) => Effect.flatMap(GameCommands, (commands) => commands.applySolutionsLanguage({ solutionsLanguage })),
};
