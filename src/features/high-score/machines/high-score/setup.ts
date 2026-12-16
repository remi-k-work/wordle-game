// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { HighScore, Events, Actions } from "./models";
import { guards } from "./guards";

// The base setup is static (schemas, guards, delays); the actors and action
// implementations are added per instance by `makeHighScoreMachine`, so a factory
// can inject the toast sink and the modal the instance shows
export const setup = setupEffect({
  schemas: {
    context: HighScore,
    events: Events,
    actions: Actions,
  },
  guards,
  delays: { successModalDelay: 3000 },
});
