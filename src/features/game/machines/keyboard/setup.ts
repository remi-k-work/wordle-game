// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { Keyboard, Events, Actions } from "./models";

// The base setup is static (schemas only); the action implementations are added
// per instance by `makeKeyboardMachine`, so a factory cannot capture module-scope atoms
export const setup = setupEffect({
  schemas: {
    context: Keyboard,
    events: Events,
    actions: Actions,
  },
});
