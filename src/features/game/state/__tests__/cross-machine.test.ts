// services, features, and other libraries
import { afterAll, assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeTestRuntime, waitForAtom } from "./harness";

// types
import type { TheSecretWord } from "@/features/game/domain/models";
import type { AtomRegistry } from "effect/reactivity";

// One isolated game instance per test file: later tests share it and re-establish
// their own preconditions through the real commands instead of rebuilding it
const game = makeTestRuntime();

// Machine boot + runtime build is heavier than a pure Effect test and the
// per-wait guards already turn a stuck state into a readable failure
const TEST_TIMEOUT = 15_000;

const dictionary = Option.some(HashSet.fromIterable(["crane", "slate", "trace"]));

const run = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A> => Effect.promise(() => game.runCommand(command));

const wait = <A>(atom: Atom.Atom<A>, predicate: (value: A) => boolean, label: string) => waitForAtom(game.registry, atom, predicate, { label });

// The shared precondition for the fan-out tests: a closed modal, loaded data,
// and a puzzle running in the word challenge and the overdrive hacks
const startPuzzle = (theSecretWord: TheSecretWord = "crane") =>
  Effect.gen(function* () {
    yield* run(Atom.set(game.state.modalMachineSendAtom, { type: "closed" }));
    yield* run(game.state.commands.publishGameData({ dictionary }));
    yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), "word challenge idle");

    yield* run(game.state.commands.publishSecretWord({ theSecretWord }));
    const wordChallenge = yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing");

    yield* wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), "overdrive hacks active");
    yield* wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("closed"), "modal closed");
    return wordChallenge;
  });

afterAll(async () => {
  await game.dispose();
});

describe("cross-machine protocol", () => {
  it.live(
    "publishSecretWord starts the word, the hacks, and the metadata",
    () =>
      Effect.gen(function* () {
        const wordChallenge = yield* startPuzzle();

        assert.strictEqual(Option.getOrNull(wordChallenge.context.theSecretWord), "crane");
        assert.deepStrictEqual(wordChallenge.context.dictionary, dictionary);

        yield* wait(game.state.wordMetaMachineAtom, (snapshot) => snapshot.matches("ready"), "word meta ready");
      }),
    TEST_TIMEOUT
  );

  it.live(
    "endPuzzle stops the hacks and opens the status modal",
    () =>
      Effect.gen(function* () {
        yield* startPuzzle();

        yield* run(game.state.commands.endPuzzle);

        yield* wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), "overdrive hacks idle");
        yield* wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), "status modal");
      }),
    TEST_TIMEOUT
  );

  it.live(
    "forfeitRun abandons the word, stops the hacks, and opens the status modal",
    () =>
      Effect.gen(function* () {
        yield* startPuzzle();

        yield* run(game.state.commands.forfeitRun);

        yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("runForfeited"), "word challenge forfeited");
        yield* wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), "overdrive hacks idle");
        yield* wait(game.state.modalMachineAtom, (snapshot) => snapshot.matches("status"), "status modal");
      }),
    TEST_TIMEOUT
  );
});
