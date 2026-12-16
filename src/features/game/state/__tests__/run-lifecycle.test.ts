// services, features, and other libraries
import { afterAll, assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeTestRuntime, waitForAtom } from "./harness";
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

// types
import type { Duration } from "effect";
import type { AtomRegistry } from "effect/reactivity";

// The harness shrinks the word-challenge reveal/reject windows to 25ms, so the
// seven reveals in the first scenario no longer dominate the runtime; the
// timeouts below are only guards that turn a stuck state into a readable failure
const TEST_TIMEOUT = 20_000;
const REVEAL_TIMEOUT = "5 seconds";

// Uppercase, like the real game-content assets. The six wrong guesses use only
// letters from the secret word, so no guess ever rules out a key that a later
// guess still needs to type. The keypad leaves exactly three letters out of the
// secret word (B, D, Z) so the EMP hack has a deterministic target set
const theSecretWord = "CRANE";
const wrongGuesses = ["NACRE", "RANCE", "CANER", "CAREN", "CERAN", "ANCRA"] as const;
const solutions = Option.some([theSecretWord]);
const dictionary = Option.some(HashSet.fromIterable([theSecretWord, ...wrongGuesses]));
const keypad = Option.some(["A", "B", "C", "D", "E", "N", "R", "Z"]);
const empTargets = ["B", "D", "Z"];

// One isolated game instance per test file: this scenario owns the whole run
// lifecycle and re-establishes its preconditions through the real commands
const game = makeTestRuntime({
  gameRpc: {
    fetchSolutions: () => Effect.succeed(solutions),
    fetchDictionary: () => Effect.succeed(dictionary),
    fetchKeypad: () => Effect.succeed(keypad),
  },
  // An empty board qualifies any completed run, so the loss below reaches the form
  highScoreRpc: { top10HighScores: () => Effect.succeed([]) },
});

const run = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A> => Effect.promise(() => game.runCommand(command));

const wait = <A>(atom: Atom.Atom<A>, predicate: (value: A) => boolean, label: string, timeout?: Duration.Input) =>
  waitForAtom(game.registry, atom, predicate, { label, timeout });

// The word challenge routes every keystroke, including Enter, as `keyPressed`
const typeWord = (word: string) =>
  Effect.gen(function* () {
    for (const letter of word) {
      yield* run(Atom.set(game.state.wordChallengeMachineSendAtom, { type: "keyPressed", pressedKey: letter }));
    }
    yield* run(Atom.set(game.state.wordChallengeMachineSendAtom, { type: "keyPressed", pressedKey: "Enter" }));
  });

afterAll(async () => {
  await game.dispose();
});

describe("run lifecycle and hack charging", () => {
  it.live(
    "starts a run, wins a word, then loses the run and qualifies for the high score",
    () =>
      Effect.gen(function* () {
        // Wait until the content is loaded and nothing is running
        yield* wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "game data ready");
        yield* wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), "run session inactive");
        yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), "word challenge idle");

        // Start the run: run-session requests the first word through game-data
        yield* run(Atom.set(game.state.runSessionMachineSendAtom, { type: "newRunStarted" }));
        const playing = yield* wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "playing" }), "run session playing");
        assert.isTrue(Option.isSome(playing.context.runId));

        const firstPuzzle = yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing");
        assert.strictEqual(Option.getOrNull(firstPuzzle.context.theSecretWord), theSecretWord);

        // Win the first word on turn one
        yield* typeWord(theSecretWord);
        const won = yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("wordWon"), "word won", REVEAL_TIMEOUT);
        assert.isTrue(Option.exists(won.context.wordScore, (score) => score.wordScore > 0));

        const betweenWords = yield* wait(
          game.state.runSessionMachineAtom,
          (snapshot) => snapshot.matches({ active: "betweenWords" }),
          "run session between words"
        );
        assert.isTrue(betweenWords.context.runScore > 0);
        assert.strictEqual(betweenWords.context.streak, 1);

        yield* wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), "overdrive hacks idle after the win");
        yield* wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), "status modal after the win");

        // Ask for the next word through the run session's between-words transition
        yield* run(Atom.set(game.state.runSessionMachineSendAtom, { type: "nextWordRequested" }));
        yield* wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "playing" }), "run session playing again");
        yield* wait(
          game.state.wordChallengeMachineAtom,
          (snapshot) => snapshot.matches("typing") && snapshot.context.currentTurn === 1,
          "word challenge typing the next word"
        );

        // Burn all six turns on valid non-secret words; each reveal returns to typing
        for (const [index, guess] of wrongGuesses.entries()) {
          yield* typeWord(guess);

          if (index < wrongGuesses.length - 1) {
            yield* wait(
              game.state.wordChallengeMachineAtom,
              (snapshot) => snapshot.matches("typing") && snapshot.context.currentTurn === index + 2,
              `word challenge typing on turn ${index + 2}`,
              REVEAL_TIMEOUT
            );
          }
        }

        yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("wordLost"), "word lost", REVEAL_TIMEOUT);

        // The loss finishes the run: session reset, result saved, high score notified
        const finished = yield* wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), "run session inactive after the loss");
        assert.isTrue(Option.isNone(finished.context.runId));

        const runResult = Option.getOrThrow(yield* wait(game.state.runResultAtom, Option.isSome, "run result saved"));
        assert.strictEqual(runResult.deathReason, "Guesses");
        assert.isTrue(runResult.runScore > 0);
        assert.strictEqual(runResult.streak, 1);

        // An empty top-10 board qualifies the run, so the high score form opens
        const highScore = yield* wait(
          game.state.highScoreMachineAtom,
          (snapshot) => snapshot.matches({ form: "enteringInitials" }),
          "high score qualification form"
        );
        assert.isTrue(highScore.context.runScore > 0);
        assert.strictEqual(highScore.context.streak, 1);
        assert.strictEqual(highScore.context.solutionsLanguage, "En");

        yield* wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), "overdrive hacks idle after the loss");
        yield* wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), "status modal after the loss");
      }),
    TEST_TIMEOUT
  );

  it.live(
    "buying the EMP hack charges the run score across the two machines",
    () =>
      Effect.gen(function* () {
        yield* wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "game data ready");
        yield* wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), "run session inactive");

        // Start a run and bank a first-word score so the hack is affordable
        yield* run(Atom.set(game.state.runSessionMachineSendAtom, { type: "newRunStarted" }));
        yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing");
        yield* typeWord(theSecretWord);

        const betweenWords = yield* wait(
          game.state.runSessionMachineAtom,
          (snapshot) => snapshot.matches({ active: "betweenWords" }),
          "run session between words"
        );
        const scoreBefore = betweenWords.context.runScore;
        assert.isTrue(scoreBefore >= OVERDRIVE_HACK_COST("emp"));

        // A purchase is only legal while a puzzle is running, so start the next word
        yield* run(Atom.set(game.state.runSessionMachineSendAtom, { type: "nextWordRequested" }));
        yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing again");
        yield* wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), "overdrive hacks active");

        // The UI entry point reads the live run score and sends the request
        yield* run(Atom.set(game.state.requestOverdriveHackAtom("emp"), undefined));

        const hacked = yield* wait(
          game.state.overdriveHacksMachineAtom,
          (snapshot) => snapshot.matches({ active: "ready" }) && snapshot.context.empNukedLetters.length === empTargets.length,
          "EMP hack applied"
        );
        assert.deepStrictEqual([...hacked.context.empNukedLetters].sort(), empTargets);

        // Charging is cross-machine: overdrive-hacks tells run-session to spend
        const charged = yield* wait(
          game.state.runSessionMachineAtom,
          (snapshot) => snapshot.context.runScore === scoreBefore - OVERDRIVE_HACK_COST("emp"),
          "run score charged"
        );
        assert.strictEqual(charged.context.runScore, scoreBefore - OVERDRIVE_HACK_COST("emp"));

        // The nuked letters are also synced to the keyboard so they stop registering
        const keyboard = yield* wait(
          game.state.keyboardMachineAtom,
          (snapshot) => snapshot.context.blockedLetters.length === empTargets.length,
          "keyboard blocked letters synced"
        );
        assert.deepStrictEqual(keyboard.context.blockedLetters, hacked.context.empNukedLetters);
      }),
    TEST_TIMEOUT
  );
});
