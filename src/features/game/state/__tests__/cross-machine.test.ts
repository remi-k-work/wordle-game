import { assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeTestGame, startWordChallenge, submitGuess } from "./harness";

const theSecretWord = "CRANE";
const dictionary = Option.some(HashSet.fromIterable([theSecretWord, "SLATE", "TRACE"]));

const makeCrossMachineTestGame = () =>
  makeTestGame({
    gameRpc: {
      fetchSolutions: () => Effect.succeedSome([theSecretWord]),
      fetchDictionary: () => Effect.succeed(dictionary),
    },
    highScoreRpc: { top10HighScores: () => Effect.succeed([]) },
  });

describe("cross-machine protocol", () => {
  it.effect("starting a run publishes the secret word, the hacks, and the metadata", () =>
    Effect.gen(function* () {
      const game = yield* makeCrossMachineTestGame();
      const { wordChallenge } = yield* startWordChallenge(game);

      assert.strictEqual(Option.getOrNull(wordChallenge.context.theSecretWord), theSecretWord);
      assert.deepStrictEqual(wordChallenge.context.dictionary, dictionary);

      yield* game.wait(game.state.wordMetaMachineAtom, (snapshot) => snapshot.matches("ready"), { label: "word meta ready" });
    }).pipe(Effect.scoped)
  );

  it.effect("winning a word stops the hacks and opens the status modal", () =>
    Effect.gen(function* () {
      const game = yield* makeCrossMachineTestGame();
      yield* startWordChallenge(game);

      yield* submitGuess(game, theSecretWord);

      yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("wordWon"), { label: "word won" });
      yield* game.wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "betweenWords" }), { label: "run session between words" });
      yield* game.wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), { label: "status modal" });
      yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), { label: "overdrive hacks idle" });
    }).pipe(Effect.scoped)
  );

  it.effect("forfeiting the run abandons the word, stops the hacks, and opens the status modal", () =>
    Effect.gen(function* () {
      const game = yield* makeCrossMachineTestGame();
      yield* startWordChallenge(game);

      yield* game.run(Atom.set(game.state.confirmForfeitRunAtom, undefined));

      yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("runForfeited"), { label: "word challenge forfeited" });
      yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), { label: "overdrive hacks idle" });
      yield* game.wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), { label: "status modal" });
      yield* game.wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), { label: "run session inactive" });
    }).pipe(Effect.scoped)
  );
});
