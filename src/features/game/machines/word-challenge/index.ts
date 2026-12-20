// services, features, and other libraries
import { HashSet, Option } from "effect";
import { assertEvent } from "xstate";
import { classifyKey } from "@/features/game/domain/validators";
import { setup } from "./setup";
import { makeWordChallengeActions } from "./actions";
import { addLetterContext, calculateScoreContext, removeLetterContext, saveGameDataContext, startNewPuzzleContext, submitGuessContext } from "./helpers";

// types
import type { WordChallengeDeps } from "./actions";
export type { WordChallengeDeps } from "./actions";

// constants
import { INITIAL_WORD_CHALLENGE, WORD_CHALLENGE_DELAYS } from "./constants";

// Built per instance: the actions report to the injected run session and read
// the injected telemetry attributes (see `WordChallengeDeps`).
export const makeWordChallengeMachine = (deps: WordChallengeDeps) =>
  setup.extend({ actions: makeWordChallengeActions(deps), delays: WORD_CHALLENGE_DELAYS }).createMachine({
    id: "wordChallenge",
    context: INITIAL_WORD_CHALLENGE(),
    initial: "awaitingGameData",

    on: {
      // Language changed → reset to awaiting new data
      solutionsLanguageChanged: { target: ".awaitingGameData", context: () => INITIAL_WORD_CHALLENGE() },

      // External letter block list updated (e.g. EMP Overdrive Hack)
      blockedLettersChanged: (args) => {
        assertEvent(args.event, "blockedLettersChanged");
        return { context: { blockedLetters: HashSet.fromIterable(args.event.blockedLetters) } };
      },

      // Forfeit the active run
      runForfeited: { target: ".runForfeited" },

      // Data loaded (initial or after language change) → park in idle
      gameDataLoaded: {
        target: ".idle",
        context: (args) => {
          assertEvent(args.event, "gameDataLoaded");
          return saveGameDataContext(args.event.dictionary);
        },
      },

      // New puzzle word picked by gameDataMachine → start typing (only once a dictionary exists)
      secretWordPicked: (args) => {
        assertEvent(args.event, "secretWordPicked");
        const dictionary = args.context.dictionary;
        if (!Option.isSome(dictionary)) return;
        return { target: ".typing", context: startNewPuzzleContext(dictionary, args.event.theSecretWord) };
      },
    },

    states: {
      // Waiting for the game data to be loaded
      awaitingGameData: {},

      // Data is loaded but no puzzle is active — waiting for "Start New Run" or "Next Word"
      idle: {},

      // User is actively building their current guess
      typing: {
        on: {
          // The machine routes the raw keyboard input natively: one classification
          // per keystroke, then a dispatch on the normalized key
          keyPressed: (args) => {
            assertEvent(args.event, "keyPressed");
            const key = classifyKey(args.event.pressedKey);

            if (key.kind === "enter") return { target: "validating" };
            if (key.kind === "backspace") return { context: removeLetterContext(args.context) };

            // Prevent typing letters already ruled out by genuine guesses or external blocks
            if (key.kind === "letter" && !HashSet.has(args.context.greyLetters, key.letter) && !HashSet.has(args.context.blockedLetters, key.letter)) {
              return { context: addLetterContext(args.context, key.letter) };
            }
          },
        },
      },

      // Immediately decide whether the submitted guess is valid
      validating: {
        type: "choice",
        choice: (args) => (args.guards.isValidWord(args) ? { target: "revealing" } : { target: "rejected" }),
      },

      // Invalid word entered; recover as soon as the user edits it
      rejected: {
        entry: (args, enq) => {
          enq(args.actions.trackInvalidGuessSubmitted, { self: args.self });
        },

        // Only allow Backspace to manually interrupt the error state
        on: {
          keyPressed: (args) => {
            assertEvent(args.event, "keyPressed");
            if (classifyKey(args.event.pressedKey).kind === "backspace") return { target: "typing", context: removeLetterContext(args.context) };
          },
        },

        // Auto-recover back to typing after the rejected row's CSS pulse animation completes
        after: { rejectedDuration: { target: "typing" } },
      },

      // Inputs are locked while tile flip animations play; the valid-guess bookkeeping
      // (telemetry + recording the guess) lives here because a choice state cannot
      // enqueue effects or patch context on its way through
      revealing: {
        entry: (args, enq) => {
          enq(args.actions.trackValidGuessSubmitted, { self: args.self, wordChallenge: args.context });
          return { context: submitGuessContext(args.context) };
        },

        after: {
          revealDuration: (args) => {
            if (args.guards.isGameWon(args)) return { target: "wordWon" };
            if (args.guards.isGameLost(args)) return { target: "wordLost" };
            return { target: "typing" };
          },
        },
      },

      // Word won, waiting for next word being requested
      wordWon: {
        entry: (args, enq) => {
          const context = calculateScoreContext(args.context);
          enq(args.actions.trackWordWon, { self: args.self, wordChallenge: context });
          enq(args.actions.onWordWon, { self: args.self, wordChallenge: context });
          return { context };
        },
      },

      // Word lost, waiting for the new run to start
      wordLost: {
        entry: (args, enq) => {
          enq(args.actions.trackWordLost, { self: args.self, wordChallenge: args.context });
          enq(args.actions.onWordLost, { self: args.self });
        },
      },

      // Run forfeited, waiting for the new run to start
      runForfeited: {},
    },
  });
