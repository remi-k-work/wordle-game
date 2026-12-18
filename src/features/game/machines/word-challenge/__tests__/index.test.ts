// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashSet, Layer, Option } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";
import { TestClock } from "effect/testing";
import { createEffectActor } from "@xstate/effect";
import { sendAndAwait } from "@xstate/effect/test";
import { makeWordChallengeMachine } from "@/features/game/machines/word-challenge";
import { WORD_CHALLENGE_DELAYS } from "@/features/game/machines/word-challenge/constants";
import { INITIAL_RUN_SESSION } from "@/features/game/machines/run-session/constants";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { freshMetricRegistry } from "@/features/telemetry/services/__tests__/fresh-metric-registry";

// types
import type { EventFromLogic } from "xstate";
import type { RunSession } from "@/features/game/machines/run-session/models";
import type { makeRunSessionMachine } from "@/features/game/machines/run-session";

const testLayer = Layer.mergeAll(AtomRegistry.layer, TelemetryTracker.layer, freshMetricRegistry);

const runSessionEvents: Array<EventFromLogic<ReturnType<typeof makeRunSessionMachine>>> = [];

const machine = makeWordChallengeMachine({
  runSessionSnapshot: Atom.make<{ readonly context: RunSession }>({ context: INITIAL_RUN_SESSION() }),
  runSessionSend: Atom.writable<unknown, EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>(
    () => undefined,
    (_ctx, event) => void runSessionEvents.push(event)
  ),
  telemetryAttributes: Effect.succeed({ sessionId: "test-session", solutionsLanguage: "En" }),
});

const dictionary = Option.some(HashSet.fromIterable(["APPLE", "BANAN"]));

// Drive the machine from `awaitingGameData` to `typing`
const typeWord = Effect.fnUntraced(function* (word: string) {
  const actor = yield* createEffectActor(machine);
  yield* sendAndAwait(actor, { type: "gameDataLoaded", dictionary });
  yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "APPLE" });
  for (const letter of word) {
    yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: letter });
  }
  return actor;
});

describe("wordChallengeMachine", () => {
  it.effect("rejects an invalid guess through the validating choice and recovers to typing", () =>
    Effect.gen(function* () {
      const actor = yield* typeWord("ZZZZZ");

      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "ENTER" });
      expect(actor.getSnapshot().matches("rejected")).toBe(true);

      yield* TestClock.adjust(WORD_CHALLENGE_DELAYS.rejectedDuration);
      expect(actor.getSnapshot().matches("typing")).toBe(true);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("records a valid guess as the validating choice moves into revealing and reports a win", () =>
    Effect.gen(function* () {
      runSessionEvents.length = 0;
      const actor = yield* typeWord("APPLE");

      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "ENTER" });
      const snapshot = actor.getSnapshot();
      expect(snapshot.matches("revealing")).toBe(true);
      expect(snapshot.context.wordleGuesses).toEqual(["APPLE"]);
      expect(snapshot.context.currentGuessWord).toBe("");

      yield* TestClock.adjust(WORD_CHALLENGE_DELAYS.revealDuration);
      expect(actor.getSnapshot().matches("wordWon")).toBe(true);
      expect(runSessionEvents).toEqual([expect.objectContaining({ type: "wordWon" })]);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("reports a loss after six incorrect valid guesses", () =>
    Effect.gen(function* () {
      runSessionEvents.length = 0;
      const lossDictionary = Option.some(HashSet.fromIterable(["APPLE", "BBBBB", "CCCCC", "DDDDD", "FFFFF", "GGGGG", "HHHHH"]));
      const actor = yield* createEffectActor(machine);
      yield* sendAndAwait(actor, { type: "gameDataLoaded", dictionary: lossDictionary });
      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "APPLE" });

      const guesses = ["BBBBB", "CCCCC", "DDDDD", "FFFFF", "GGGGG", "HHHHH"];
      for (const guess of guesses) {
        for (const letter of guess) {
          yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: letter });
        }
        yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "ENTER" });
        yield* TestClock.adjust(WORD_CHALLENGE_DELAYS.revealDuration);
      }

      expect(actor.getSnapshot().matches("wordLost")).toBe(true);
      expect(runSessionEvents).toEqual([{ type: "wordLost" }]);
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("rejects letters in blockedLettersChanged regardless of case", () =>
    Effect.gen(function* () {
      const actor = yield* typeWord("");

      yield* sendAndAwait(actor, { type: "blockedLettersChanged", blockedLetters: ["A", "B"] });
      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "a" });
      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "B" });
      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "c" });

      expect(actor.getSnapshot().context.currentGuessWord).toBe("C");
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("keeps blockedLetters intact after a valid guess submission", () =>
    Effect.gen(function* () {
      const actor = yield* typeWord("");

      yield* sendAndAwait(actor, { type: "blockedLettersChanged", blockedLetters: ["Q"] });
      for (const letter of "BANAN") {
        yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: letter });
      }
      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "ENTER" });
      yield* TestClock.adjust(WORD_CHALLENGE_DELAYS.revealDuration);
      expect(actor.getSnapshot().matches("typing")).toBe(true);

      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "q" });
      expect(actor.getSnapshot().context.currentGuessWord).toBe("");
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );

  it.effect("clears blockedLetters on secretWordPicked and solutionsLanguageChanged", () =>
    Effect.gen(function* () {
      const actor = yield* typeWord("");

      yield* sendAndAwait(actor, { type: "blockedLettersChanged", blockedLetters: ["A"] });
      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "BANAN" });
      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "a" });
      expect(actor.getSnapshot().context.currentGuessWord).toBe("A");

      yield* sendAndAwait(actor, { type: "blockedLettersChanged", blockedLetters: ["B"] });
      yield* sendAndAwait(actor, { type: "solutionsLanguageChanged" });
      yield* sendAndAwait(actor, { type: "gameDataLoaded", dictionary });
      yield* sendAndAwait(actor, { type: "secretWordPicked", theSecretWord: "APPLE" });
      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "b" });
      expect(actor.getSnapshot().context.currentGuessWord).toBe("B");
    }).pipe(Effect.scoped, Effect.provide(testLayer))
  );
});
