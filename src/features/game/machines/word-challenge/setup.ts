// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { WordChallenge, Events, Actions } from "./models";
import { guards } from "./guards";
import { actions } from "./actions";

// constants
import { WORD_CHALLENGE_DELAYS } from "./constants";

export const setup = setupEffect({
  schemas: {
    context: WordChallenge,
    events: Events,
    actions: Actions,
  },
  guards,
  actions,
  // Named delays so the reveal/reject windows are readable here
  delays: WORD_CHALLENGE_DELAYS,
});
