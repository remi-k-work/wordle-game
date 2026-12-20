// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { makeWordChallengeMachine } from "@/features/game/machines/word-challenge";
import { WORD_CHALLENGE_DELAYS } from "@/features/game/machines/word-challenge/constants";
import { INITIAL_RUN_SESSION } from "@/features/game/machines/run-session/constants";
import { makeEventSink, withActor } from "@/lib/__tests__/machine-harness";

// types
import type { EventFromLogic } from "xstate";
import type { TestActorHandle } from "@/lib/__tests__/machine-harness";
import type { RunSession } from "@/features/game/machines/run-session/models";
import type { makeRunSessionMachine } from "@/features/game/machines/run-session";

const makeTestMachine = () => {
  const runSessionSink = makeEventSink<EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>();
  const machine = makeWordChallengeMachine({
    runSessionSnapshot: Atom.make<{ readonly context: RunSession }>({ context: INITIAL_RUN_SESSION() }),
    runSessionSend: runSessionSink.atom,
    telemetryAttributes: Effect.succeed({ sessionId: "test-session", solutionsLanguage: "En" }),
  });

  return { machine, runSessionEvents: runSessionSink.events };
};

const dictionary = Option.some(HashSet.fromIterable(["APPLE", "BANAN"]));

// Drive the machine from `awaitingGameData` to `typing`
const setupWord = Effect.fnUntraced(function* (send: TestActorHandle<ReturnType<typeof makeTestMachine>["machine"]>["send"], word: string) {
  yield* send({ type: "gameDataLoaded", dictionary });
  yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
  for (const letter of word) {
    yield* send({ type: "keyPressed", pressedKey: letter });
  }
});

describe("wordChallengeMachine", () => {
  it.effect("rejects an invalid guess through the validating choice and recovers to typing", () => {
    const { machine } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* setupWord(send, "ZZZZZ");

        yield* send({ type: "keyPressed", pressedKey: "ENTER" });
        assert.isTrue(snapshot().matches("rejected"));

        yield* TestClock.adjust(WORD_CHALLENGE_DELAYS.rejectedDuration);
        assert.isTrue(snapshot().matches("typing"));
      })
    );
  });

  it.effect("records a valid guess as the validating choice moves into revealing and reports a win", () => {
    const { machine, runSessionEvents } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* setupWord(send, "APPLE");

        yield* send({ type: "keyPressed", pressedKey: "ENTER" });
        const current = snapshot();
        assert.isTrue(current.matches("revealing"));
        assert.deepEqual(current.context.wordleGuesses, ["APPLE"]);
        assert.strictEqual(current.context.currentGuessWord, "");

        yield* TestClock.adjust(WORD_CHALLENGE_DELAYS.revealDuration);
        assert.isTrue(snapshot().matches("wordWon"));
        assert.lengthOf(runSessionEvents, 1);
        assert.strictEqual(runSessionEvents[0].type, "wordWon");
      })
    );
  });

  it.effect("reports a loss after six incorrect valid guesses", () => {
    const { machine, runSessionEvents } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        const lossDictionary = Option.some(HashSet.fromIterable(["APPLE", "BBBBB", "CCCCC", "DDDDD", "FFFFF", "GGGGG", "HHHHH"]));
        yield* send({ type: "gameDataLoaded", dictionary: lossDictionary });
        yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });

        const guesses = ["BBBBB", "CCCCC", "DDDDD", "FFFFF", "GGGGG", "HHHHH"];
        for (const guess of guesses) {
          for (const letter of guess) {
            yield* send({ type: "keyPressed", pressedKey: letter });
          }
          yield* send({ type: "keyPressed", pressedKey: "ENTER" });
          yield* TestClock.adjust(WORD_CHALLENGE_DELAYS.revealDuration);
        }

        assert.isTrue(snapshot().matches("wordLost"));
        assert.deepEqual(runSessionEvents, [{ type: "wordLost" }]);
      })
    );
  });

  it.effect("rejects letters in blockedLettersChanged regardless of case", () => {
    const { machine } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* setupWord(send, "");

        yield* send({ type: "blockedLettersChanged", blockedLetters: ["A", "B"] });
        yield* send({ type: "keyPressed", pressedKey: "a" });
        yield* send({ type: "keyPressed", pressedKey: "B" });
        yield* send({ type: "keyPressed", pressedKey: "c" });

        assert.strictEqual(snapshot().context.currentGuessWord, "C");
      })
    );
  });

  it.effect("keeps blockedLetters intact after a valid guess submission", () => {
    const { machine } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* setupWord(send, "");

        yield* send({ type: "blockedLettersChanged", blockedLetters: ["Q"] });
        for (const letter of "BANAN") {
          yield* send({ type: "keyPressed", pressedKey: letter });
        }
        yield* send({ type: "keyPressed", pressedKey: "ENTER" });
        yield* TestClock.adjust(WORD_CHALLENGE_DELAYS.revealDuration);
        assert.isTrue(snapshot().matches("typing"));

        yield* send({ type: "keyPressed", pressedKey: "q" });
        assert.strictEqual(snapshot().context.currentGuessWord, "");
      })
    );
  });

  it.effect("clears blockedLetters on secretWordPicked and solutionsLanguageChanged", () => {
    const { machine } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* setupWord(send, "");

        yield* send({ type: "blockedLettersChanged", blockedLetters: ["A"] });
        yield* send({ type: "secretWordPicked", theSecretWord: "BANAN" });
        yield* send({ type: "keyPressed", pressedKey: "a" });
        assert.strictEqual(snapshot().context.currentGuessWord, "A");

        yield* send({ type: "blockedLettersChanged", blockedLetters: ["B"] });
        yield* send({ type: "solutionsLanguageChanged" });
        yield* send({ type: "gameDataLoaded", dictionary });
        yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
        yield* send({ type: "keyPressed", pressedKey: "b" });
        assert.strictEqual(snapshot().context.currentGuessWord, "B");
      })
    );
  });
});
