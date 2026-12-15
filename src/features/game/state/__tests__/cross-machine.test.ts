// services, features, and other libraries
import { afterAll, assert, beforeAll, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { vi } from "vite-plus/test";
import { makeTestRuntime, waitForAtom } from "./harness";

// types
import type { TheSecretWord } from "@/features/game/domain/models";
import type { AtomRegistry } from "effect/reactivity";
import type { TestGameRuntime } from "./harness";

// The production module captures its runtimes at module scope, so the mock has
// to be installed before any state module is imported. The container is filled
// by `beforeAll` before those dynamic imports run; the getters keep the mocked
// module live instead of snapshotting `undefined` at registration time
const mocks = vi.hoisted(() => ({ runtime: undefined as TestGameRuntime | undefined }));

vi.mock("@/lib/runtime-client", () => ({
  get RuntimeAtom() {
    return requireRuntime().RuntimeAtom;
  },
  get RuntimeTelemetryStarter() {
    return requireRuntime().RuntimeAtom;
  },
  get RuntimeClient() {
    return requireRuntime().RuntimeClient;
  },
}));

const requireRuntime = (): TestGameRuntime => {
  if (!mocks.runtime) throw new Error("The test runtime must be installed before importing @/lib/runtime-client consumers");
  return mocks.runtime;
};

type CommandsModule = typeof import("../commands");
type WordChallengeModule = typeof import("../word-challenge");
type WordMetaModule = typeof import("../word-meta");
type OverdriveHacksModule = typeof import("@/features/overdrive-hacks/state/overdrive-hacks");
type ModalModule = typeof import("@/state/modal");

interface CrossMachineTest {
  readonly runtime: TestGameRuntime;
  readonly commands: CommandsModule;
  readonly wordChallenge: WordChallengeModule;
  readonly wordMeta: WordMetaModule;
  readonly overdriveHacks: OverdriveHacksModule;
  readonly modal: ModalModule;
}

// One runtime per test file: the state modules bind their actors to the mocked
// runtime at import time, so later tests in this file share it and re-establish
// their own preconditions through the real commands instead of re-importing
let game: CrossMachineTest;

// Machine boot + runtime build is heavier than a pure Effect test and the
// per-wait guards already turn a stuck state into a readable failure
const TEST_TIMEOUT = 15_000;

const dictionary = Option.some(HashSet.fromIterable(["crane", "slate", "trace"]));

const run = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A> => Effect.promise(() => game.runtime.runCommand(command));

const wait = <A>(atom: Atom.Atom<A>, predicate: (value: A) => boolean, label: string) => waitForAtom(game.runtime.registry, atom, predicate, { label });

// The shared precondition for the fan-out tests: a closed modal, loaded data,
// and a puzzle running in the word challenge and the overdrive hacks
const startPuzzle = (theSecretWord: TheSecretWord = "crane") =>
  Effect.gen(function* () {
    yield* run(Atom.set(game.modal.modalMachineSendAtom, { type: "closed" }));
    yield* run(game.commands.publishGameData({ dictionary }));
    yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), "word challenge idle");

    yield* run(game.commands.publishSecretWord({ theSecretWord }));
    const wordChallenge = yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing");

    yield* wait(game.overdriveHacks.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), "overdrive hacks active");
    yield* wait(game.modal.modalMachineAtom, (snapshot) => snapshot.matches("closed"), "modal closed");
    return wordChallenge;
  });

beforeAll(async () => {
  const runtime = makeTestRuntime();
  mocks.runtime = runtime;

  // Import the protocol together with its state peers on purpose: this is the
  // cycle order that used to capture uninitialized send atoms in `commands.ts`,
  // so these tests also protect the lazy command construction
  const [commands, wordChallenge, wordMeta, overdriveHacks, modal] = await Promise.all([
    import("../commands"),
    import("../word-challenge"),
    import("../word-meta"),
    import("@/features/overdrive-hacks/state/overdrive-hacks"),
    import("@/state/modal"),
  ]);

  game = { runtime, commands, wordChallenge, wordMeta, overdriveHacks, modal };
});

afterAll(async () => {
  await game.runtime.dispose();
  mocks.runtime = undefined;
});

describe("cross-machine protocol", () => {
  it.live(
    "publishSecretWord starts the word, the hacks, and the metadata",
    () =>
      Effect.gen(function* () {
        const wordChallenge = yield* startPuzzle();

        assert.strictEqual(Option.getOrNull(wordChallenge.context.theSecretWord), "crane");
        assert.deepStrictEqual(wordChallenge.context.dictionary, dictionary);

        yield* wait(game.wordMeta.wordMetaMachineAtom, (snapshot) => snapshot.matches("ready"), "word meta ready");
      }),
    TEST_TIMEOUT
  );

  it.live(
    "endPuzzle stops the hacks and opens the status modal",
    () =>
      Effect.gen(function* () {
        yield* startPuzzle();

        yield* run(game.commands.endPuzzle);

        yield* wait(game.overdriveHacks.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), "overdrive hacks idle");
        yield* wait(game.modal.modalMachineAtom, (snapshot) => snapshot.matches("status"), "status modal");
      }),
    TEST_TIMEOUT
  );

  it.live(
    "forfeitRun abandons the word, stops the hacks, and opens the status modal",
    () =>
      Effect.gen(function* () {
        yield* startPuzzle();

        yield* run(game.commands.forfeitRun);

        yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("runForfeited"), "word challenge forfeited");
        yield* wait(game.overdriveHacks.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), "overdrive hacks idle");
        yield* wait(game.modal.modalMachineAtom, (snapshot) => snapshot.matches("status"), "status modal");
      }),
    TEST_TIMEOUT
  );
});
