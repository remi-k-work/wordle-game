// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { HighScore, Events, Actions } from "./models";
import { actors } from "./actors";
import { actions } from "./actions";
import { guards } from "./guards";

export const setup = setupEffect({
  schemas: {
    context: HighScore,
    events: Events,
    actions: Actions,
  },
  guards,
  actors,
  actions,
  delays: { successModalDelay: 3000 },
});
