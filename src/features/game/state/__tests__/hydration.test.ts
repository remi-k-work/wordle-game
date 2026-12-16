// services, features, and other libraries
import { afterAll, assert, describe, it } from "@effect/vitest";
import { DateTime, Effect, Option, Schema } from "effect";
import { makeTestRuntime } from "./harness";
import { RunSession } from "@/features/game/machines/run-session/models";
import { GameSettings } from "@/features/settings/machines/game-settings/models";

// constants
import { INITIAL_GAME_SETTINGS } from "@/features/settings/machines/game-settings/constants";

// types
import type { RunSession as RunSessionType } from "@/features/game/machines/run-session/models";

// Both machines read a synchronous store during their atom's first read, so a
// returning user's persisted run and settings are already in context by the
// time the UI renders. The values below mirror what `localStorage` would hold.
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

// The same JSON form the KVS writes, so the seed is exactly what a returning
// user would have on disk
const encodeRun = Schema.encodeSync(Schema.fromJsonString(Schema.toCodecJson(RunSession)));
const encodeSettings = Schema.encodeSync(Schema.fromJsonString(Schema.toCodecJson(GameSettings)));

const persisted = new Map<string, string>([
  [RUN_KEY, encodeRun(persistedRun)],
  [SETTINGS_KEY, encodeSettings(persistedSettings)],
]);

// One isolated instance over the real composition root, seeded before the first
// atom read; nothing reads until the assertions below, so hydration is
// deterministic and needs no sleep or module-cache ordering
const game = makeTestRuntime({ persisted });

// Machine boot + RPC round-trips are heavier than a pure Effect test and the
// per-wait guards already turn a stuck state into a readable failure
const TEST_TIMEOUT = 15_000;

afterAll(async () => {
  await game.dispose();
});

describe("persisted hydration", () => {
  it.live(
    "hydrates the run session and settings from a seeded KVS and mirrors them back",
    () =>
      Effect.sync(() => {
        // The store is synchronous, so the first read already sees the persisted
        // run: there is no window where the machine boots from the default. Every
        // assertion here is a synchronous registry read, so no generator is needed.
        const runSession = game.registry.get(game.state.runSessionMachineAtom);
        assert.deepStrictEqual(runSession.context.runId, persistedRun.runId);
        assert.strictEqual(runSession.context.runScore, persistedRun.runScore);
        assert.strictEqual(runSession.context.streak, persistedRun.streak);
        assert.strictEqual(runSession.context.bestRunScore, persistedRun.bestRunScore);
        assert.strictEqual(runSession.context.bestStreak, persistedRun.bestStreak);

        // Settings hydrate from the same store, so a load that reads the language
        // on its first turn never sees the default
        assert.strictEqual(game.registry.get(game.state.gameSettingsSolutionsLanguageAtom), "Pl");

        // Reading the snapshots mirrors them back; the persisted values must
        // survive instead of being clobbered by the machine defaults
        assert.strictEqual(game.values.get(RUN_KEY), encodeRun(persistedRun));
        assert.strictEqual(game.values.get(SETTINGS_KEY), encodeSettings(persistedSettings));
      }),
    TEST_TIMEOUT
  );
});
