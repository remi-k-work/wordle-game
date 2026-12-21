// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { OverdriveHacks, Events, Actions } from "./models";
import { guards } from "./guards";
import { actors } from "./actors";
import { actions } from "./actions";

export const setup = setupEffect({
  schemas: {
    context: OverdriveHacks,
    events: Events,
    actions: Actions,
  },
  guards,
  actors,
  actions,
});
