// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { createEffectActor } from "@xstate/effect";
import { sendAndAwait } from "@xstate/effect/test";
import { makeWordChallengeMachine } from "@/features/game/machines/word-challenge";
import { INITIAL_RUN_SESSION } from "@/features/game/machines/run-session/constants";

// types
import type { EventFromLogic } from "xstate";
import type { RunSession } from "@/features/game/machines/run-session/models";
import type { makeRunSessionMachine } from "@/features/game/machines/run-session";

// The word challenge's actions write telemetry and notify the run session
// through shared atoms. These tests cover the machine's own transitions, so
// those side effects are stubbed instead of standing up the atom runtime.
const machine = makeWordChallengeMachine({
  runSessionSnapshot: Atom.make<{ readonly context: RunSession }>({ context: INITIAL_RUN_SESSION() }),
  runSessionSend: Atom.writable<unknown, EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>(
    () => undefined,
    () => {}
  ),
  telemetryAttributes: Effect.succeed({ sessionId: "test-session", solutionsLanguage: "En" }),
}).provide({
  actions: {
    trackInvalidGuessSubmitted: () => Effect.void,
    trackValidGuessSubmitted: () => Effect.void,
    trackWordWon: () => Effect.void,
    onWordWon: () => Effect.void,
    trackWordLost: () => Effect.void,
    onWordLost: () => Effect.void,
  },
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
  it.effect("rejects an invalid guess through the validating choice", () =>
    Effect.gen(function* () {
      const actor = yield* typeWord("ZZZZZ");

      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "ENTER" });
      expect(actor.getSnapshot().matches("rejected")).toBe(true);
    }).pipe(Effect.scoped)
  );

  it.effect("records a valid guess as the validating choice moves into revealing", () =>
    Effect.gen(function* () {
      const actor = yield* typeWord("APPLE");

      yield* sendAndAwait(actor, { type: "keyPressed", pressedKey: "ENTER" });
      const snapshot = actor.getSnapshot();
      expect(snapshot.matches("revealing")).toBe(true);
      expect(snapshot.context.wordleGuesses).toEqual(["APPLE"]);
      expect(snapshot.context.currentGuessWord).toBe("");
    }).pipe(Effect.scoped)
  );
});
