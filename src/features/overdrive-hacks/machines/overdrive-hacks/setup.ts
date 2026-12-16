// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { OverdriveHacks, Events, Actions } from "./models";
import { guards } from "./guards";

// The base setup is static (schemas and guards); the actors and actions are added
// per instance by `makeOverdriveHacksMachine`, so a factory can inject that
// instance's peer atoms and sends
export const setup = setupEffect({
  schemas: {
    context: OverdriveHacks,
    events: Events,
    actions: Actions,
  },
  guards,
});
