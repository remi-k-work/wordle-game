// services, features, and other libraries
import { afterAll, assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeTestRuntime, waitForAtom } from "./harness";

// types
import type { AtomRegistry } from "effect/reactivity";

// One solution keeps `Random.choice` deterministic; the dictionary and keypad
// prove that the other two fetches reached the machine context too
const secretWord = "crane";
const solutions = Option.some([secretWord]);
const dictionary = Option.some(HashSet.fromIterable(["crane", "slate", "trace"]));
const keypad = Option.some(["a", "c", "e", "n", "r", "s", "t"]);

// One isolated game instance per test file: later tests re-establish their own
// preconditions through the real commands instead of rebuilding it
const game = makeTestRuntime({
  gameRpc: {
    fetchSolutions: () => Effect.succeed(solutions),
    fetchDictionary: () => Effect.succeed(dictionary),
    fetchKeypad: () => Effect.succeed(keypad),
  },
});

// Machine boot + RPC round-trips are heavier than a pure Effect test and the
// per-wait guards already turn a stuck state into a readable failure
const TEST_TIMEOUT = 15_000;

const run = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A> => Effect.promise(() => game.runCommand(command));

const wait = <A>(atom: Atom.Atom<A>, predicate: (value: A) => boolean, label: string) => waitForAtom(game.registry, atom, predicate, { label });

afterAll(async () => {
  await game.dispose();
});

describe("game-data flow", () => {
  it.live(
    "loads the current language and publishes the dictionary without starting a word",
    () =>
      Effect.gen(function* () {
        const gameData = yield* wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "game data ready");

        assert.deepStrictEqual(gameData.context.solutions, solutions);
        assert.deepStrictEqual(gameData.context.dictionary, dictionary);
        assert.deepStrictEqual(gameData.context.keypad, keypad);

        const wordChallenge = yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), "word challenge idle");
        assert.deepStrictEqual(wordChallenge.context.dictionary, dictionary);
        assert.isTrue(Option.isNone(wordChallenge.context.theSecretWord));
      }),
    TEST_TIMEOUT
  );

  it.live(
    "requestNextWord picks a solution, closes the modal, and starts the puzzle",
    () =>
      Effect.gen(function* () {
        yield* wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "game data ready");
        yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), "word challenge idle");

        // Open the status modal first: requesting a word has to close it again
        yield* run(Atom.set(game.state.modalMachineSendAtom, { type: "opened", modalType: "status" }));
        yield* wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), "status modal");

        yield* run(game.state.commands.requestNextWord);

        const wordChallenge = yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing");
        assert.strictEqual(Option.getOrNull(wordChallenge.context.theSecretWord), secretWord);

        yield* wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), "overdrive hacks active");
        yield* wait(game.state.wordMetaMachineAtom, (snapshot) => snapshot.matches("ready"), "word meta ready");
        yield* wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("closed"), "modal closed");
      }),
    TEST_TIMEOUT
  );
});
