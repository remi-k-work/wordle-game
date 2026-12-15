// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { HighScore, Events, Actions } from "./models";
import { top10HighScoresActor, addNewHighScoreActor } from "./actors";
import { guards } from "./guards";

// The base setup is static (schemas, guards, RPC actors, delays); the action
// implementations are added per instance by `makeHighScoreMachine`, so a factory
// can inject the modal the instance shows
export const setup = setupEffect({
  schemas: {
    context: HighScore,
    events: Events,
    actions: Actions,
  },
  guards,
  actors: { top10HighScoresActor, addNewHighScoreActor },
  delays: { successModalDelay: 3000 },
});
