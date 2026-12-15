// services, features, and other libraries
import { afterAll, assert, beforeAll, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { vi } from "vite-plus/test";
import { makeTestRuntime, waitForAtom } from "./harness";

// types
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
type GameDataModule = typeof import("../game-data");
type WordChallengeModule = typeof import("../word-challenge");
type WordMetaModule = typeof import("../word-meta");
type OverdriveHacksModule = typeof import("@/features/overdrive-hacks/state/overdrive-hacks");
type ModalModule = typeof import("@/state/modal");

interface GameDataFlowTest {
  readonly runtime: TestGameRuntime;
  readonly commands: CommandsModule;
  readonly gameData: GameDataModule;
  readonly wordChallenge: WordChallengeModule;
  readonly wordMeta: WordMetaModule;
  readonly overdriveHacks: OverdriveHacksModule;
  readonly modal: ModalModule;
}

// One runtime per test file: the state modules bind their actors to the mocked
// runtime at import time, so later tests re-establish their own preconditions
// through the real commands instead of re-importing
let game: GameDataFlowTest;

// Machine boot + RPC round-trips are heavier than a pure Effect test and the
// per-wait guards already turn a stuck state into a readable failure
const TEST_TIMEOUT = 15_000;

// One solution keeps `Random.choice` deterministic; the dictionary and keypad
// prove that the other two fetches reached the machine context too
const secretWord = "crane";
const solutions = Option.some([secretWord]);
const dictionary = Option.some(HashSet.fromIterable(["crane", "slate", "trace"]));
const keypad = Option.some(["a", "c", "e", "n", "r", "s", "t"]);

const run = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A> => Effect.promise(() => game.runtime.runCommand(command));

const wait = <A>(atom: Atom.Atom<A>, predicate: (value: A) => boolean, label: string) => waitForAtom(game.runtime.registry, atom, predicate, { label });

beforeAll(async () => {
  const runtime = makeTestRuntime({
    gameRpc: {
      fetchSolutions: () => Effect.succeed(solutions),
      fetchDictionary: () => Effect.succeed(dictionary),
      fetchKeypad: () => Effect.succeed(keypad),
    },
  });
  mocks.runtime = runtime;

  const [commands, gameData, wordChallenge, wordMeta, overdriveHacks, modal] = await Promise.all([
    import("../commands"),
    import("../game-data"),
    import("../word-challenge"),
    import("../word-meta"),
    import("@/features/overdrive-hacks/state/overdrive-hacks"),
    import("@/state/modal"),
  ]);

  game = { runtime, commands, gameData, wordChallenge, wordMeta, overdriveHacks, modal };
});

afterAll(async () => {
  await game.runtime.dispose();
  mocks.runtime = undefined;
});

describe("game-data flow", () => {
  it.live(
    "loads the current language and publishes the dictionary without starting a word",
    () =>
      Effect.gen(function* () {
        const gameData = yield* wait(game.gameData.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "game data ready");

        assert.deepStrictEqual(gameData.context.solutions, solutions);
        assert.deepStrictEqual(gameData.context.dictionary, dictionary);
        assert.deepStrictEqual(gameData.context.keypad, keypad);

        const wordChallenge = yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), "word challenge idle");
        assert.deepStrictEqual(wordChallenge.context.dictionary, dictionary);
        assert.isTrue(Option.isNone(wordChallenge.context.theSecretWord));
      }),
    TEST_TIMEOUT
  );

  it.live(
    "requestNextWord picks a solution, closes the modal, and starts the puzzle",
    () =>
      Effect.gen(function* () {
        yield* wait(game.gameData.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "game data ready");
        yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), "word challenge idle");

        // Open the status modal first: requesting a word has to close it again
        yield* run(Atom.set(game.modal.modalMachineSendAtom, { type: "opened", modalType: "status" }));
        yield* wait(game.modal.modalMachineAtom, (snapshot) => snapshot.matches("status"), "status modal");

        yield* run(game.commands.requestNextWord);

        const wordChallenge = yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing");
        assert.strictEqual(Option.getOrNull(wordChallenge.context.theSecretWord), secretWord);

        yield* wait(game.overdriveHacks.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), "overdrive hacks active");
        yield* wait(game.wordMeta.wordMetaMachineAtom, (snapshot) => snapshot.matches("ready"), "word meta ready");
        yield* wait(game.modal.modalMachineAtom, (snapshot) => snapshot.matches("closed"), "modal closed");
      }),
    TEST_TIMEOUT
  );
});
