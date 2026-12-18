// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeTestGame } from "./harness";

// types
import type { TheSecretWord } from "@/features/game/domain/models";
import type { TestGame } from "./harness";

const dictionary = Option.some(HashSet.fromIterable(["crane", "slate", "trace"]));

// The shared precondition for the fan-out tests: a closed modal, loaded data,
// and a puzzle running in the word challenge and the overdrive hacks
const startPuzzle = (game: TestGame, theSecretWord: TheSecretWord = "crane") =>
  Effect.gen(function* () {
    yield* game.run(Atom.set(game.state.modalMachineSendAtom, { type: "closed" }));
    yield* game.run(game.state.commands.publishGameData({ dictionary }));
    yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), { label: "word challenge idle" });

    yield* game.run(game.state.commands.publishSecretWord({ theSecretWord }));
    const wordChallenge = yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), {
      label: "word challenge typing",
    });

    yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), { label: "overdrive hacks active" });
    yield* game.wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("closed"), { label: "modal closed" });
    return wordChallenge;
  });

describe("cross-machine protocol", () => {
  it.effect("publishSecretWord starts the word, the hacks, and the metadata", () =>
    Effect.gen(function* () {
      const game = yield* makeTestGame();
      const wordChallenge = yield* startPuzzle(game);

      assert.strictEqual(Option.getOrNull(wordChallenge.context.theSecretWord), "crane");
      assert.deepStrictEqual(wordChallenge.context.dictionary, dictionary);

      yield* game.wait(game.state.wordMetaMachineAtom, (snapshot) => snapshot.matches("ready"), { label: "word meta ready" });
    }).pipe(Effect.scoped)
  );

  it.effect("endPuzzle stops the hacks and opens the status modal", () =>
    Effect.gen(function* () {
      const game = yield* makeTestGame();
      yield* startPuzzle(game);

      yield* game.run(game.state.commands.endPuzzle);

      yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), { label: "overdrive hacks idle" });
      yield* game.wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), { label: "status modal" });
    }).pipe(Effect.scoped)
  );

  it.effect("forfeitRun abandons the word, stops the hacks, and opens the status modal", () =>
    Effect.gen(function* () {
      const game = yield* makeTestGame();
      yield* startPuzzle(game);

      yield* game.run(game.state.commands.forfeitRun);

      yield* game.wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("runForfeited"), { label: "word challenge forfeited" });
      yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), { label: "overdrive hacks idle" });
      yield* game.wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), { label: "status modal" });
    }).pipe(Effect.scoped)
  );
});
