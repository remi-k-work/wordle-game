// services, features, and other libraries
import { afterAll, assert, beforeAll, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { vi } from "vite-plus/test";
import { makeTestRuntime, waitForAtom } from "./harness";
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

// types
import type { Duration } from "effect";
import type { AtomRegistry } from "effect/reactivity";
import type { TestGameRuntime } from "./harness";

// The production module captures its runtimes at module scope, so the mock has
// to be installed before any state module is imported. The container is filled
// by `beforeAll` before those dynamic imports run; the getters keep the mocked
// module live instead of snapshotting `undefined` at registration time
const mocks = vi.hoisted(() => ({ runtime: undefined as TestGameRuntime | undefined }));

vi.mock("@/lib/runtime-client", () => ({
  get RuntimeAtom() {
    return requireRuntime().RuntimeAtom;
  },
  get RuntimeTelemetryStarter() {
    return requireRuntime().RuntimeAtom;
  },
  get RuntimeClient() {
    return requireRuntime().RuntimeClient;
  },
}));

const requireRuntime = (): TestGameRuntime => {
  if (!mocks.runtime) throw new Error("The test runtime must be installed before importing @/lib/runtime-client consumers");
  return mocks.runtime;
};

type GameDataModule = typeof import("../game-data");
type WordChallengeModule = typeof import("../word-challenge");
type RunSessionModule = typeof import("../run-session");
type OverdriveHacksModule = typeof import("@/features/overdrive-hacks/state/overdrive-hacks");
type HighScoreModule = typeof import("@/features/high-score/state/high-score");
type KeyboardModule = typeof import("../keyboard");
type ModalModule = typeof import("@/state/modal");

interface RunLifecycleTest {
  readonly runtime: TestGameRuntime;
  readonly gameData: GameDataModule;
  readonly wordChallenge: WordChallengeModule;
  readonly runSession: RunSessionModule;
  readonly overdriveHacks: OverdriveHacksModule;
  readonly highScore: HighScoreModule;
  readonly keyboard: KeyboardModule;
  readonly modal: ModalModule;
}

// One runtime per test file: the state modules bind their actors to the mocked
// runtime at import time, so this scenario owns the whole run lifecycle
let game: RunLifecycleTest;

// Seven reveals (one winning word + six losing guesses) at the production
// 1.5s reveal duration already take ~11s, so leave generous headroom for a
// loaded machine; the per-wait guards still fail fast on a stuck state
const TEST_TIMEOUT = 45_000;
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

const run = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A> => Effect.promise(() => game.runtime.runCommand(command));

const wait = <A>(atom: Atom.Atom<A>, predicate: (value: A) => boolean, label: string, timeout?: Duration.Input) =>
  waitForAtom(game.runtime.registry, atom, predicate, { label, timeout });

// The word challenge routes every keystroke, including Enter, as `keyPressed`
const typeWord = (word: string) =>
  Effect.gen(function* () {
    for (const letter of word) {
      yield* run(Atom.set(game.wordChallenge.wordChallengeMachineSendAtom, { type: "keyPressed", pressedKey: letter }));
    }
    yield* run(Atom.set(game.wordChallenge.wordChallengeMachineSendAtom, { type: "keyPressed", pressedKey: "Enter" }));
  });

beforeAll(async () => {
  const runtime = makeTestRuntime({
    gameRpc: {
      fetchSolutions: () => Effect.succeed(solutions),
      fetchDictionary: () => Effect.succeed(dictionary),
      fetchKeypad: () => Effect.succeed(keypad),
    },
    // An empty board qualifies any completed run, so the loss below reaches the form
    highScoreRpc: { top10HighScores: () => Effect.succeed([]) },
  });
  mocks.runtime = runtime;

  const [gameData, wordChallenge, runSession, overdriveHacks, highScore, keyboard, modal] = await Promise.all([
    import("../game-data"),
    import("../word-challenge"),
    import("../run-session"),
    import("@/features/overdrive-hacks/state/overdrive-hacks"),
    import("@/features/high-score/state/high-score"),
    import("../keyboard"),
    import("@/state/modal"),
  ]);

  game = { runtime, gameData, wordChallenge, runSession, overdriveHacks, highScore, keyboard, modal };
});

afterAll(async () => {
  await game.runtime.dispose();
  mocks.runtime = undefined;
});

describe("run lifecycle and hack charging", () => {
  it.live(
    "starts a run, wins a word, then loses the run and qualifies for the high score",
    () =>
      Effect.gen(function* () {
        // Wait until the content is loaded and nothing is running
        yield* wait(game.gameData.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "game data ready");
        yield* wait(game.runSession.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), "run session inactive");
        yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), "word challenge idle");

        // Start the run: run-session requests the first word through game-data
        yield* run(Atom.set(game.runSession.runSessionMachineSendAtom, { type: "newRunStarted" }));
        const playing = yield* wait(game.runSession.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "playing" }), "run session playing");
        assert.isTrue(Option.isSome(playing.context.runId));

        const firstPuzzle = yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing");
        assert.strictEqual(Option.getOrNull(firstPuzzle.context.theSecretWord), theSecretWord);

        // Win the first word on turn one
        yield* typeWord(theSecretWord);
        const won = yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("wordWon"), "word won", REVEAL_TIMEOUT);
        assert.isTrue(Option.exists(won.context.wordScore, (score) => score.wordScore > 0));

        const betweenWords = yield* wait(
          game.runSession.runSessionMachineAtom,
          (snapshot) => snapshot.matches({ active: "betweenWords" }),
          "run session between words"
        );
        assert.isTrue(betweenWords.context.runScore > 0);
        assert.strictEqual(betweenWords.context.streak, 1);

        yield* wait(game.overdriveHacks.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), "overdrive hacks idle after the win");
        yield* wait(game.modal.modalMachineAtom, (snapshot) => snapshot.matches("status"), "status modal after the win");

        // Ask for the next word through the run session's between-words transition
        yield* run(Atom.set(game.runSession.runSessionMachineSendAtom, { type: "nextWordRequested" }));
        yield* wait(game.runSession.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "playing" }), "run session playing again");
        yield* wait(
          game.wordChallenge.wordChallengeMachineAtom,
          (snapshot) => snapshot.matches("typing") && snapshot.context.currentTurn === 1,
          "word challenge typing the next word"
        );

        // Burn all six turns on valid non-secret words; each reveal returns to typing
        for (const [index, guess] of wrongGuesses.entries()) {
          yield* typeWord(guess);

          if (index < wrongGuesses.length - 1) {
            yield* wait(
              game.wordChallenge.wordChallengeMachineAtom,
              (snapshot) => snapshot.matches("typing") && snapshot.context.currentTurn === index + 2,
              `word challenge typing on turn ${index + 2}`,
              REVEAL_TIMEOUT
            );
          }
        }

        yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("wordLost"), "word lost", REVEAL_TIMEOUT);

        // The loss finishes the run: session reset, result saved, high score notified
        const finished = yield* wait(game.runSession.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), "run session inactive after the loss");
        assert.isTrue(Option.isNone(finished.context.runId));

        const runResult = Option.getOrThrow(yield* wait(game.runSession.runResultAtom, Option.isSome, "run result saved"));
        assert.strictEqual(runResult.deathReason, "Guesses");
        assert.isTrue(runResult.runScore > 0);
        assert.strictEqual(runResult.streak, 1);

        // An empty top-10 board qualifies the run, so the high score form opens
        const highScore = yield* wait(
          game.highScore.highScoreMachineAtom,
          (snapshot) => snapshot.matches({ form: "enteringInitials" }),
          "high score qualification form"
        );
        assert.isTrue(highScore.context.runScore > 0);
        assert.strictEqual(highScore.context.streak, 1);
        assert.strictEqual(highScore.context.solutionsLanguage, "En");

        yield* wait(game.overdriveHacks.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), "overdrive hacks idle after the loss");
        yield* wait(game.modal.modalMachineAtom, (snapshot) => snapshot.matches("status"), "status modal after the loss");
      }),
    TEST_TIMEOUT
  );

  it.live(
    "buying the EMP hack charges the run score across the two machines",
    () =>
      Effect.gen(function* () {
        yield* wait(game.gameData.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "game data ready");
        yield* wait(game.runSession.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), "run session inactive");

        // Start a run and bank a first-word score so the hack is affordable
        yield* run(Atom.set(game.runSession.runSessionMachineSendAtom, { type: "newRunStarted" }));
        yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing");
        yield* typeWord(theSecretWord);

        const betweenWords = yield* wait(
          game.runSession.runSessionMachineAtom,
          (snapshot) => snapshot.matches({ active: "betweenWords" }),
          "run session between words"
        );
        const scoreBefore = betweenWords.context.runScore;
        assert.isTrue(scoreBefore >= OVERDRIVE_HACK_COST("emp"));

        // A purchase is only legal while a puzzle is running, so start the next word
        yield* run(Atom.set(game.runSession.runSessionMachineSendAtom, { type: "nextWordRequested" }));
        yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing again");
        yield* wait(game.overdriveHacks.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), "overdrive hacks active");

        // The UI entry point reads the live run score and sends the request
        yield* run(Atom.set(game.overdriveHacks.requestOverdriveHackAtom("emp"), undefined));

        const hacked = yield* wait(
          game.overdriveHacks.overdriveHacksMachineAtom,
          (snapshot) => snapshot.matches({ active: "ready" }) && snapshot.context.empNukedLetters.length === empTargets.length,
          "EMP hack applied"
        );
        assert.deepStrictEqual([...hacked.context.empNukedLetters].sort(), empTargets);

        // Charging is cross-machine: overdrive-hacks tells run-session to spend
        const charged = yield* wait(
          game.runSession.runSessionMachineAtom,
          (snapshot) => snapshot.context.runScore === scoreBefore - OVERDRIVE_HACK_COST("emp"),
          "run score charged"
        );
        assert.strictEqual(charged.context.runScore, scoreBefore - OVERDRIVE_HACK_COST("emp"));

        // The nuked letters are also synced to the keyboard so they stop registering
        const keyboard = yield* wait(
          game.keyboard.keyboardMachineAtom,
          (snapshot) => snapshot.context.blockedLetters.length === empTargets.length,
          "keyboard blocked letters synced"
        );
        assert.deepStrictEqual(keyboard.context.blockedLetters, hacked.context.empNukedLetters);
      }),
    TEST_TIMEOUT
  );
});
