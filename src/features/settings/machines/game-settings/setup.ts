// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { GameSettings, Events, Actions } from "./models";

// The base setup is static (schemas only); the action implementations are added
// per instance by `makeGameSettingsMachine`, so a factory can inject that
// instance's commands instead of capturing the module-scope protocol
export const setup = setupEffect({
  schemas: {
    context: GameSettings,
    input: GameSettings,
    events: Events,
    actions: Actions,
  },
});
