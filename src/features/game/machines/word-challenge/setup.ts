// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { WordChallenge, Events, Actions } from "./models";
import { guards } from "./guards";

// The base setup is static (schemas, guards, delays); the actions are added per
// instance by `makeWordChallengeMachine`, so a factory can inject that instance's
// run session atoms
export const setup = setupEffect({
  schemas: {
    context: WordChallenge,
    events: Events,
    actions: Actions,
  },
  guards,
  // Named delays so the reveal/reject windows are readable here and overridable in tests
  delays: { revealDuration: 1500, rejectedDuration: 4000 },
});
