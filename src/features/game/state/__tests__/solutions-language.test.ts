// services, features, and other libraries
import { afterAll, assert, describe, it } from "@effect/vitest";
import { Effect, Equal, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeTestRuntime, waitForAtom } from "./harness";

// types
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { GameData } from "@/features/game/machines/game-data/models";
import type { AtomRegistry } from "effect/reactivity";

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

// One isolated game instance per test file: the scenario below owns its whole
// lifecycle and re-establishes its preconditions through the real commands
const game = makeTestRuntime({
  gameRpc: {
    fetchSolutions: ({ solutionsLanguage }) => Effect.succeed(gameDataByLanguage[solutionsLanguage].solutions),
    fetchDictionary: ({ solutionsLanguage }) => Effect.succeed(gameDataByLanguage[solutionsLanguage].dictionary),
    fetchKeypad: ({ solutionsLanguage }) => Effect.succeed(gameDataByLanguage[solutionsLanguage].keypad),
  },
});

const run = <A, E>(command: Effect.Effect<A, E, AtomRegistry.AtomRegistry>): Effect.Effect<A> => Effect.promise(() => game.runCommand(command));

const wait = <A>(atom: Atom.Atom<A>, predicate: (value: A) => boolean, label: string) => waitForAtom(game.registry, atom, predicate, { label });

afterAll(async () => {
  await game.dispose();
});

describe("solutions language switch", () => {
  it.live(
    "toggling the language abandons the active run and reloads every machine",
    () =>
      Effect.gen(function* () {
        // Precondition: the default English data loaded and no run is active
        const englishData = yield* wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "english game data ready");
        assert.deepStrictEqual(englishData.context.dictionary, gameDataByLanguage.En.dictionary);
        yield* wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), "run session inactive");

        // Start a real run so the switch has an active run and a live puzzle to abandon
        yield* run(Atom.set(game.state.runSessionMachineSendAtom, { type: "newRunStarted" }));
        const playing = yield* wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches({ active: "playing" }), "run session playing");
        assert.isTrue(Option.isSome(playing.context.runId));

        const englishWord = yield* wait(game.state.wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), "word challenge typing");
        assert.strictEqual(Option.getOrNull(englishWord.context.theSecretWord), "crane");
        yield* wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), "overdrive hacks active");

        // The settings machine is the real caller of `applySolutionsLanguage`
        yield* run(Atom.set(game.state.gameSettingsMachineSendAtom, { type: "solutionsLanguageToggled" }));
        const settings = yield* wait(
          game.state.gameSettingsMachineAtom,
          (snapshot) => snapshot.context.solutionsLanguage === "Pl",
          "settings switched to Polish"
        );
        assert.strictEqual(settings.context.solutionsLanguage, "Pl");

        // The active run is abandoned and the persisted session resets
        const inactive = yield* wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), "run session inactive after switch");
        assert.isTrue(Option.isNone(inactive.context.runId));
        assert.isTrue(Option.isNone(inactive.context.createdAt));
        assert.strictEqual(inactive.context.runScore, 0);
        assert.strictEqual(inactive.context.streak, 0);

        // Word challenge resets, then adopts the reloaded Polish dictionary
        const polishPuzzle = yield* wait(
          game.state.wordChallengeMachineAtom,
          (snapshot) => snapshot.matches("idle") && Equal.equals(snapshot.context.dictionary, gameDataByLanguage.Pl.dictionary),
          "word challenge idle with the Polish dictionary"
        );
        assert.isTrue(Option.isNone(polishPuzzle.context.theSecretWord));

        yield* wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), "overdrive hacks idle");
        yield* wait(game.state.wordMetaMachineAtom, (snapshot) => snapshot.matches("awaitingTheSecretWord"), "word meta reset");

        // Game data reloaded for the selected language
        const polishData = yield* wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), "polish game data ready");
        assert.deepStrictEqual(polishData.context.solutions, gameDataByLanguage.Pl.solutions);
        assert.deepStrictEqual(polishData.context.dictionary, gameDataByLanguage.Pl.dictionary);
        assert.deepStrictEqual(polishData.context.keypad, gameDataByLanguage.Pl.keypad);
      }),
    TEST_TIMEOUT
  );
});
