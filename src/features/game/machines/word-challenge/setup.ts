// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { WordChallenge, Events, Actions } from "./models";
import { guards } from "./guards";

// constants
import { WORD_CHALLENGE_DELAYS } from "./constants";

// The base setup is static (schemas, guards, delays); the actions and the delay
// override are added per instance by `makeWordChallengeMachine`, so a factory can
// inject that instance's run session atoms and a test can shrink its timings
export const setup = setupEffect({
  schemas: {
    context: WordChallenge,
    events: Events,
    actions: Actions,
  },
  guards,
  // Named delays so the reveal/reject windows are readable here; the factory
  // passes the per-instance values, which default to these
  delays: WORD_CHALLENGE_DELAYS,
});
