// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { RunSession, Events, Actions } from "./models";
import { guards } from "./guards";

// The base setup is static (schemas, input, guards); the actions are added per
// instance by `makeRunSessionMachine`, so a factory can inject that instance's
// result atom, settings selector, high score send, and commands
export const setup = setupEffect({
  schemas: {
    context: RunSession,

    // The machine is hydrated from the persisted KVS atom, whose value is the createActor input
    input: RunSession,
    events: Events,
    actions: Actions,
  },
  guards,
});
