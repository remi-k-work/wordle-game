// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeTestGame } from "./harness";

// One solution keeps `Random.choice` deterministic; the dictionary and keypad
// prove that the other two fetches reached the machine context too
const secretWord = "crane";
const solutions = Option.some([secretWord]);
const dictionary = Option.some(HashSet.fromIterable(["crane", "slate", "trace"]));
const keypad = Option.some(["a", "c", "e", "n", "r", "s", "t"]);

const makeGameDataTestGame = () =>
  makeTestGame({
    gameRpc: {
      fetchSolutions: () => Effect.succeed(solutions),
      fetchDictionary: () => Effect.succeed(dictionary),
      fetchKeypad: () => Effect.succeed(keypad),
    },
  });

describe("game-data flow", () => {
  it.effect("loads the current language and publishes the dictionary without starting a word", () =>
    Effect.gen(function* () {
      const game = yield* makeGameDataTestGame();
      const gameData = yield* game.wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), { label: "game data ready" });

      assert.deepStrictEqual(gameData.context.solutions, solutions);
      assert.deepStrictEqual(gameData.context.dictionary, dictionary);
      assert.deepStrictEqual(gameData.context.keypad, keypad);

      const wordChallenge = yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), {
        label: "word challenge idle",
      });
      assert.deepStrictEqual(wordChallenge.context.dictionary, dictionary);
      assert.isTrue(Option.isNone(wordChallenge.context.theSecretWord));
    }).pipe(Effect.scoped)
  );

  it.effect("requestNextWord picks a solution, closes the modal, and starts the puzzle", () =>
    Effect.gen(function* () {
      const game = yield* makeGameDataTestGame();
      yield* game.wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), { label: "game data ready" });
      yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), { label: "word challenge idle" });

      // Open the status modal first: requesting a word has to close it again
      yield* game.run(Atom.set(game.state.modalMachineSendAtom, { type: "opened", modalType: "status" }));
      yield* game.wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), { label: "status modal" });

      yield* game.run(game.state.commands.requestNextWord);

      const wordChallenge = yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), {
        label: "word challenge typing",
      });
      assert.strictEqual(Option.getOrNull(wordChallenge.context.theSecretWord), secretWord);

      yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), { label: "overdrive hacks active" });
      yield* game.wait(game.state.wordMetaMachineAtom, (snapshot) => snapshot.matches("ready"), { label: "word meta ready" });
      yield* game.wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("closed"), { label: "modal closed" });
    }).pipe(Effect.scoped)
  );
});
