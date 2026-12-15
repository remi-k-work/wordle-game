// services, features, and other libraries
import { setupEffect } from "@xstate/effect";
import { WordMeta, Events } from "./models";

// The base setup is static (schemas only); the actors are added per instance by
// `makeWordMetaMachine`, so a factory can inject that instance's settings selector
export const setup = setupEffect({
  schemas: {
    context: WordMeta,
    events: Events,
  },
});
