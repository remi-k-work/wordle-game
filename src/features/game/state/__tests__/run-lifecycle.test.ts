import { assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeTestGame, startWordChallenge, submitGuess } from "./harness";
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

const theSecretWord = "CRANE";
const wrongGuesses = ["NACRE", "RANCE", "CANER", "CAREN", "CERAN", "ANCRA"] as const;
const solutions = Option.some([theSecretWord]);
const dictionary = Option.some(HashSet.fromIterable([theSecretWord, ...wrongGuesses]));
const keypad = Option.some(["A", "B", "C", "D", "E", "N", "R", "Z"]);
const empTargets = ["B", "D", "Z"];

const makeRunLifecycleTestGame = () =>
  makeTestGame({
    gameRpc: {
      fetchSolutions: () => Effect.succeed(solutions),
      fetchDictionary: () => Effect.succeed(dictionary),
      fetchKeypad: () => Effect.succeed(keypad),
    },
    // An empty board qualifies any completed run, so the loss below reaches the form
    highScoreRpc: { top10HighScores: () => Effect.succeed([]) },
  });

describe("run lifecycle and hack charging", () => {
  it.effect("starts a run, wins a word, then loses the run and qualifies for the high score", () =>
    Effect.gen(function* () {
      const game = yield* makeRunLifecycleTestGame();

      const { runSession, wordChallenge: firstWordChallenge } = yield* startWordChallenge(game);
      assert.isTrue(Option.isSome(runSession.context.runId));
      assert.strictEqual(Option.getOrNull(firstWordChallenge.context.theSecretWord), theSecretWord);

      yield* submitGuess(game, theSecretWord);
      const won = yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("wordWon"), { label: "word won" });
      assert.isTrue(Option.exists(won.context.wordScore, (score) => score.wordScore > 0));

      const betweenWords = yield* game.wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "betweenWords" }), {
        label: "run session between words",
      });
      assert.isTrue(betweenWords.context.runScore > 0);
      assert.strictEqual(betweenWords.context.streak, 1);

      yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), {
        label: "overdrive hacks idle after the win",
      });
      yield* game.wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), { label: "status modal after the win" });

      yield* game.run(Atom.set(game.state.runSessionMachineSendAtom, { type: "nextWordRequested" }));
      yield* game.wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "playing" }), {
        label: "run session playing again",
      });
      yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing") && snapshot.context.currentTurn === 1, {
        label: "word challenge typing the next word",
      });

      for (const [index, guess] of wrongGuesses.entries()) {
        yield* submitGuess(game, guess);

        if (index < wrongGuesses.length - 1) {
          yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing") && snapshot.context.currentTurn === index + 2, {
            label: `word challenge typing on turn ${index + 2}`,
          });
        }
      }

      yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("wordLost"), { label: "word lost" });

      const finished = yield* game.wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), {
        label: "run session inactive after the loss",
      });
      assert.isTrue(Option.isNone(finished.context.runId));

      const runResult = Option.getOrThrow(yield* game.wait(game.state.runResultAtom, Option.isSome, { label: "run result saved" }));
      assert.strictEqual(runResult.deathReason, "Guesses");
      assert.isTrue(runResult.runScore > 0);
      assert.strictEqual(runResult.streak, 1);

      const highScore = yield* game.wait(game.state.highScoreMachineAtom, (snapshot) => snapshot.matches({ form: "enteringInitials" }), {
        label: "high score qualification form",
      });
      assert.isTrue(highScore.context.runScore > 0);
      assert.strictEqual(highScore.context.streak, 1);
      assert.strictEqual(highScore.context.solutionsLanguage, "En");

      yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), {
        label: "overdrive hacks idle after the loss",
      });
      yield* game.wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), { label: "status modal after the loss" });
    }).pipe(Effect.scoped)
  );

  it.effect("buying the EMP hack charges the run score across the two machines", () =>
    Effect.gen(function* () {
      const game = yield* makeRunLifecycleTestGame();

      yield* startWordChallenge(game);
      yield* submitGuess(game, theSecretWord);

      const betweenWords = yield* game.wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "betweenWords" }), {
        label: "run session between words",
      });
      const scoreBefore = betweenWords.context.runScore;
      assert.isTrue(scoreBefore >= OVERDRIVE_HACK_COST("emp"));

      yield* game.run(Atom.set(game.state.runSessionMachineSendAtom, { type: "nextWordRequested" }));
      yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), { label: "word challenge typing again" });
      yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), { label: "overdrive hacks active" });

      yield* game.run(Atom.set(game.state.requestOverdriveHackAtom("emp"), undefined));

      const hacked = yield* game.wait(
        game.state.overdriveHacksMachineAtom,
        (snapshot) => snapshot.matches({ active: "ready" }) && snapshot.context.empNukedLetters.length === empTargets.length,
        { label: "EMP hack applied" }
      );
      assert.deepStrictEqual([...hacked.context.empNukedLetters].sort(), empTargets);

      const charged = yield* game.wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.context.runScore === scoreBefore - OVERDRIVE_HACK_COST("emp"), {
        label: "run score charged",
      });
      assert.strictEqual(charged.context.runScore, scoreBefore - OVERDRIVE_HACK_COST("emp"));

      const blocked = yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => HashSet.size(snapshot.context.blockedLetters) === empTargets.length, {
        label: "word challenge blocked letters synced",
      });
      assert.deepStrictEqual([...blocked.context.blockedLetters].sort(), empTargets);

      const nukedLetter = empTargets[0];
      const allowedLetter = ["A", "B", "C", "D", "E", "F", "G"].find((l) => !empTargets.includes(l))!;
      yield* game.run(Atom.set(game.state.wordChallengeMachineSendAtom, { type: "keyPressed", pressedKey: nukedLetter }));
      yield* game.run(Atom.set(game.state.wordChallengeMachineSendAtom, { type: "keyPressed", pressedKey: allowedLetter }));
      const afterTyping = yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.context.currentGuessWord === allowedLetter, {
        label: "allowed letter typed",
      });
      assert.strictEqual(afterTyping.context.currentGuessWord, allowedLetter);
    }).pipe(Effect.scoped)
  );
});
