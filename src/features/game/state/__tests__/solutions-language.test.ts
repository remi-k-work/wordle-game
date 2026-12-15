// services, features, and other libraries
import { afterAll, assert, beforeAll, describe, it } from "@effect/vitest";
import { Effect, Equal, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { vi } from "vite-plus/test";
import { makeTestRuntime, waitForAtom } from "./harness";

// types
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { GameData } from "@/features/game/machines/game-data/models";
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
type RunSessionModule = typeof import("../run-session");
type OverdriveHacksModule = typeof import("@/features/overdrive-hacks/state/overdrive-hacks");
type GameSettingsModule = typeof import("@/features/settings/state/game-settings");

interface SolutionsLanguageTest {
  readonly runtime: TestGameRuntime;
  readonly commands: CommandsModule;
  readonly gameData: GameDataModule;
  readonly wordChallenge: WordChallengeModule;
  readonly wordMeta: WordMetaModule;
  readonly runSession: RunSessionModule;
  readonly overdriveHacks: OverdriveHacksModule;
  readonly gameSettings: GameSettingsModule;
}

// One runtime per test file: the state modules bind their actors to the mocked
// runtime at import time, so the scenario below owns its whole lifecycle
let game: SolutionsLanguageTest;

// Machine boot + RPC round-trips are heavier than a pure Effect test and the
// per-wait guards already turn a stuck state into a readable failure
const TEST_TIMEOUT = 15_000;

// Distinct content per language proves the reload used the newly selected
// language, and one solution each keeps `Random.choice` deterministic
const gameDataByLanguage = {
  En: {
    solutions: Option.some(["crane"]),
    dictionary: Option.some(HashSet.fromIterable(["crane", "slate", "trace"])),
    keypad: Option.some(["a", "c", "e", "n", "r", "s", "t"]),
  },
  Pl: {
    solutions: Option.some(["slowo"]),
    dictionary: Option.some(HashSet.fromIterable(["slowo", "krany", "trawa"])),
    keypad: Option.some(["a", "k", "l", "n", "o", "r", "s", "w", "y"]),
  },
} as const satisfies Record<SolutionsLanguage, GameData>;

const run = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A> => Effect.promise(() => game.runtime.runCommand(command));

const wait = <A>(atom: Atom.Atom<A>, predicate: (value: A) => boolean, label: string) => waitForAtom(game.runtime.registry, atom, predicate, { label });

beforeAll(async () => {
  const runtime = makeTestRuntime({
    gameRpc: {
      fetchSolutions: ({ solutionsLanguage }) => Effect.succeed(gameDataByLanguage[solutionsLanguage].solutions),
      fetchDictionary: ({ solutionsLanguage }) => Effect.succeed(gameDataByLanguage[solutionsLanguage].dictionary),
      fetchKeypad: ({ solutionsLanguage }) => Effect.succeed(gameDataByLanguage[solutionsLanguage].keypad),
    },
  });
  mocks.runtime = runtime;

  const [commands, gameData, wordChallenge, wordMeta, runSession, overdriveHacks, gameSettings] = await Promise.all([
    import("../commands"),
    import("../game-data"),
    import("../word-challenge"),
    import("../word-meta"),
    import("../run-session"),
    import("@/features/overdrive-hacks/state/overdrive-hacks"),
    import("@/features/settings/state/game-settings"),
  ]);

  game = { runtime, commands, gameData, wordChallenge, wordMeta, runSession, overdriveHacks, gameSettings };
});

afterAll(async () => {
  await game.runtime.dispose();
  mocks.runtime = undefined;
});

describe("solutions language switch", () => {
  it.live(
    "toggling the language abandons the active run and reloads every machine",
    () =>
      Effect.gen(function* () {
        // Precondition: the default English data loaded and no run is active
        const englishData = yield* wait(game.gameData.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "english game data ready");
        assert.deepStrictEqual(englishData.context.dictionary, gameDataByLanguage.En.dictionary);
        yield* wait(game.runSession.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), "run session inactive");

        // Start a real run so the switch has an active run and a live puzzle to abandon
        yield* run(Atom.set(game.runSession.runSessionMachineSendAtom, { type: "newRunStarted" }));
        const playing = yield* wait(game.runSession.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "playing" }), "run session playing");
        assert.isTrue(Option.isSome(playing.context.runId));

        const englishWord = yield* wait(game.wordChallenge.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing");
        assert.strictEqual(Option.getOrNull(englishWord.context.theSecretWord), "crane");
        yield* wait(game.overdriveHacks.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), "overdrive hacks active");

        // The settings machine is the real caller of `applySolutionsLanguage`
        yield* run(Atom.set(game.gameSettings.gameSettingsMachineSendAtom, { type: "solutionsLanguageToggled" }));
        const settings = yield* wait(
          game.gameSettings.gameSettingsMachineAtom,
          (snapshot) => snapshot.context.solutionsLanguage === "Pl",
          "settings switched to Polish"
        );
        assert.strictEqual(settings.context.solutionsLanguage, "Pl");

        // The active run is abandoned and the persisted session resets
        const inactive = yield* wait(game.runSession.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), "run session inactive after switch");
        assert.isTrue(Option.isNone(inactive.context.runId));
        assert.isTrue(Option.isNone(inactive.context.createdAt));
        assert.strictEqual(inactive.context.runScore, 0);
        assert.strictEqual(inactive.context.streak, 0);

        // Word challenge resets, then adopts the reloaded Polish dictionary
        const polishPuzzle = yield* wait(
          game.wordChallenge.wordChallengeMachineAtom,
          (snapshot) => snapshot.matches("idle") && Equal.equals(snapshot.context.dictionary, gameDataByLanguage.Pl.dictionary),
          "word challenge idle with the Polish dictionary"
        );
        assert.isTrue(Option.isNone(polishPuzzle.context.theSecretWord));

        yield* wait(game.overdriveHacks.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), "overdrive hacks idle");
        yield* wait(game.wordMeta.wordMetaMachineAtom, (snapshot) => snapshot.matches("awaitingTheSecretWord"), "word meta reset");

        // Game data reloaded for the selected language
        const polishData = yield* wait(game.gameData.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "polish game data ready");
        assert.deepStrictEqual(polishData.context.solutions, gameDataByLanguage.Pl.solutions);
        assert.deepStrictEqual(polishData.context.dictionary, gameDataByLanguage.Pl.dictionary);
        assert.deepStrictEqual(polishData.context.keypad, gameDataByLanguage.Pl.keypad);
      }),
    TEST_TIMEOUT
  );
});
