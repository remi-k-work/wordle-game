import { assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Option, Schema } from "effect";
import { makeTestGame } from "./harness";
import { RunSession } from "@/features/game/machines/run-session/models";
import { GameSettings } from "@/features/settings/machines/game-settings/models";
import { INITIAL_GAME_SETTINGS } from "@/features/settings/machines/game-settings/constants";
import type { RunSession as RunSessionType } from "@/features/game/machines/run-session/models";

const RUN_KEY = "@wordle/runSession";
const SETTINGS_KEY = "@wordle/gameSettings";

const persistedRun: RunSessionType = {
  runId: Option.some("00000000-0000-4000-8000-000000000001"),
  createdAt: Option.some(DateTime.nowUnsafe()),
  runScore: 12,
  streak: 2,
  bestRunScore: 42,
  bestStreak: 3,
};

const persistedSettings = { ...INITIAL_GAME_SETTINGS, solutionsLanguage: "Pl" } as const;

const encodeRun = Schema.encodeSync(Schema.fromJsonString(Schema.toCodecJson(RunSession)));
const encodeSettings = Schema.encodeSync(Schema.fromJsonString(Schema.toCodecJson(GameSettings)));

const persisted = new Map<string, string>([
  [RUN_KEY, encodeRun(persistedRun)],
  [SETTINGS_KEY, encodeSettings(persistedSettings)],
]);

describe("persisted hydration", () => {
  it.effect("hydrates the run session and settings from a seeded KVS and mirrors them back", () =>
    Effect.gen(function* () {
      const game = yield* makeTestGame({ persisted });

      const runSession = game.registry.get(game.state.runSessionMachineAtom);
      assert.deepStrictEqual(runSession.context.runId, persistedRun.runId);
      assert.strictEqual(runSession.context.runScore, persistedRun.runScore);
      assert.strictEqual(runSession.context.streak, persistedRun.streak);
      assert.strictEqual(runSession.context.bestRunScore, persistedRun.bestRunScore);
      assert.strictEqual(runSession.context.bestStreak, persistedRun.bestStreak);

      assert.strictEqual(game.registry.get(game.state.gameSettingsSolutionsLanguageAtom), "Pl");

      assert.strictEqual(game.values.get(RUN_KEY), encodeRun(persistedRun));
      assert.strictEqual(game.values.get(SETTINGS_KEY), encodeSettings(persistedSettings));
    }).pipe(Effect.scoped)
  );
});
