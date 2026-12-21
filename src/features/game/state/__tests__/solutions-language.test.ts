import { assert, describe, it } from "@effect/vitest";
import { Effect, Equal, HashSet, Option } from "effect";
import { Atom } from "effect/reactivity";
import { makeTestGame, startWordChallenge } from "./harness";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { GameData } from "@/features/game/machines/game-data/models";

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

describe("solutions language switch", () => {
  it.effect("toggling the language abandons the active run and reloads every machine", () =>
    Effect.gen(function* () {
      const game = yield* makeTestGame({
        gameRpc: {
          fetchSolutions: ({ solutionsLanguage }) => Effect.succeed(gameDataByLanguage[solutionsLanguage].solutions),
          fetchDictionary: ({ solutionsLanguage }) => Effect.succeed(gameDataByLanguage[solutionsLanguage].dictionary),
          fetchKeypad: ({ solutionsLanguage }) => Effect.succeed(gameDataByLanguage[solutionsLanguage].keypad),
        },
      });

      const englishData = yield* game.wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), {
        label: "english game data ready",
      });
      assert.deepStrictEqual(englishData.context.dictionary, gameDataByLanguage.En.dictionary);

      const { runSession, wordChallenge: englishWordChallenge } = yield* startWordChallenge(game);
      assert.isTrue(Option.isSome(runSession.context.runId));
      assert.strictEqual(Option.getOrNull(englishWordChallenge.context.theSecretWord), "crane");

      yield* game.run(Atom.set(game.state.gameSettingsMachineSendAtom, { type: "solutionsLanguageToggled" }));
      const settings = yield* game.wait(game.state.gameSettingsMachineAtom, (snapshot) => snapshot.context.solutionsLanguage === "Pl", {
        label: "settings switched to Polish",
      });
      assert.strictEqual(settings.context.solutionsLanguage, "Pl");

      const inactive = yield* game.wait(game.state.runSessionMachineAtom, (snapshot) => snapshot.matches("inactive"), {
        label: "run session inactive after switch",
      });
      assert.isTrue(Option.isNone(inactive.context.runId));
      assert.isTrue(Option.isNone(inactive.context.createdAt));
      assert.strictEqual(inactive.context.runScore, 0);
      assert.strictEqual(inactive.context.streak, 0);

      const polishWordChallenge = yield* game.wait(
        game.state.wordChallengeMachineAtom,
        (snapshot) => snapshot.matches("idle") && Equal.equals(snapshot.context.dictionary, gameDataByLanguage.Pl.dictionary),
        { label: "word challenge idle with the Polish dictionary" }
      );
      assert.isTrue(Option.isNone(polishWordChallenge.context.theSecretWord));

      yield* game.wait(game.state.overdriveHacksMachineAtom, (snapshot) => snapshot.matches("idle"), { label: "overdrive hacks idle" });
      yield* game.wait(game.state.wordMetaMachineAtom, (snapshot) => snapshot.matches("awaitingTheSecretWord"), { label: "word meta reset" });

      const polishData = yield* game.wait(game.state.gameDataMachineAtom, (snapshot) => snapshot.matches("ready"), {
        label: "polish game data ready",
      });
      assert.deepStrictEqual(polishData.context.solutions, gameDataByLanguage.Pl.solutions);
      assert.deepStrictEqual(polishData.context.dictionary, gameDataByLanguage.Pl.dictionary);
      assert.deepStrictEqual(polishData.context.keypad, gameDataByLanguage.Pl.keypad);
    }).pipe(Effect.scoped)
  );
});
