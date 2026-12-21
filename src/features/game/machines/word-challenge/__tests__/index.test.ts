import { assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Layer, Option } from "effect";
import { TestClock } from "effect/testing";
import { wordChallengeMachine } from "@/features/game/machines/word-challenge";
import { withActor } from "@/lib/__tests__/machine-harness";
import { makeGameTelemetryFake, makeRunSessionPeerFake } from "@/features/game/machines/__tests__/peer-fakes";
import type { TestActorHandle } from "@/lib/__tests__/machine-harness";
import { WORD_CHALLENGE_DELAYS } from "@/features/game/machines/word-challenge/constants";

const makeTestMachine = () => {
  const runSession = makeRunSessionPeerFake();
  const telemetry = makeGameTelemetryFake({ sessionId: "test-session", solutionsLanguage: "En" });
  return {
    layer: Layer.mergeAll(runSession.layer, telemetry.layer),
    runSessionEvents: runSession.events,
  };
};

const dictionary = Option.some(HashSet.fromIterable(["APPLE", "BANAN"]));

const setupWord = Effect.fnUntraced(function* (send: TestActorHandle<typeof wordChallengeMachine>["send"], word: string) {
  yield* send({ type: "gameDataLoaded", dictionary });
  yield* send({ type: "secretWordPicked", theSecretWord: "APPLE" });
  for (const letter of word) {
    yield* send({ type: "keyPressed", pressedKey: letter });
  }
});

describe("wordChallengeMachine", () => {
  it.effect("rejects an invalid guess through the validating choice and recovers to typing", () => {
    const { layer } = makeTestMachine();
    return withActor(
      wordChallengeMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* setupWord(send, "ZZZZZ");

          yield* send({ type: "keyPressed", pressedKey: "ENTER" });
          assert.isTrue(snapshot().matches("rejected"));

          yield* TestClock.adjust(WORD_CHALLENGE_DELAYS.rejectedDuration);
          assert.isTrue(snapshot().matches("typing"));
        }),
      { layer }
    );
  });

  it.effect("records a valid guess as the validating choice moves into revealing and reports a win", () => {
    const { layer, runSessionEvents } = makeTestMachine();
    return withActor(
      wordChallengeMachine,
      ({ send, snapshot }) =>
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
        }),
      { layer }
    );
  });

  it.effect("reports a loss after six incorrect valid guesses", () => {
    const { layer, runSessionEvents } = makeTestMachine();
    return withActor(
      wordChallengeMachine,
      ({ send, snapshot }) =>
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
        }),
      { layer }
    );
  });

  it.effect("rejects letters in blockedLettersChanged regardless of case", () => {
    const { layer } = makeTestMachine();
    return withActor(
      wordChallengeMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* setupWord(send, "");

          yield* send({ type: "blockedLettersChanged", blockedLetters: ["A", "B"] });
          yield* send({ type: "keyPressed", pressedKey: "a" });
          yield* send({ type: "keyPressed", pressedKey: "B" });
          yield* send({ type: "keyPressed", pressedKey: "c" });

          assert.strictEqual(snapshot().context.currentGuessWord, "C");
        }),
      { layer }
    );
  });

  it.effect("keeps blockedLetters intact after a valid guess submission", () => {
    const { layer } = makeTestMachine();
    return withActor(
      wordChallengeMachine,
      ({ send, snapshot }) =>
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
        }),
      { layer }
    );
  });

  it.effect("clears blockedLetters on secretWordPicked and solutionsLanguageChanged", () => {
    const { layer } = makeTestMachine();
    return withActor(
      wordChallengeMachine,
      ({ send, snapshot }) =>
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
        }),
      { layer }
    );
  });
});
