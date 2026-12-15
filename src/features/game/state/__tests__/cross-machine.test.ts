// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect, HashSet, Option } from "effect";
import { vi } from "vite-plus/test";
import { makeTestRuntime, waitForAtom } from "./harness";

// types
import type { TestGameRuntime } from "./harness";

// The production module captures its runtimes at module scope, so the mock has
// to be installed before any state module is imported. The container is filled
// by the test before those dynamic imports run; the getters keep the mocked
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

describe("cross-machine protocol", () => {
  it.live(
    "publishSecretWord starts the word, the hacks, and the metadata",
    () =>
      Effect.gen(function* () {
        const runtime = makeTestRuntime();
        mocks.runtime = runtime;

        const { publishGameData, publishSecretWord } = yield* Effect.promise(() => import("../commands"));
        const { wordChallengeMachineAtom } = yield* Effect.promise(() => import("../word-challenge"));
        const { wordMetaMachineAtom } = yield* Effect.promise(() => import("../word-meta"));
        const { overdriveHacksMachineAtom } = yield* Effect.promise(() => import("@/features/overdrive-hacks/state/overdrive-hacks"));

        const theSecretWord = "crane";
        const dictionary = Option.some(HashSet.fromIterable([theSecretWord, "slate", "trace"]));

        yield* Effect.promise(() => runtime.runCommand(publishGameData({ dictionary })));
        yield* waitForAtom(runtime.registry, wordChallengeMachineAtom, (snapshot) => snapshot.matches("idle"), {
          label: "word challenge idle",
        });

        yield* Effect.promise(() => runtime.runCommand(publishSecretWord({ theSecretWord })));

        const wordChallenge = yield* waitForAtom(runtime.registry, wordChallengeMachineAtom, (snapshot) => snapshot.matches("typing"), {
          label: "word challenge typing",
        });
        assert.strictEqual(Option.getOrNull(wordChallenge.context.theSecretWord), theSecretWord);
        assert.deepStrictEqual(wordChallenge.context.dictionary, dictionary);

        yield* waitForAtom(runtime.registry, overdriveHacksMachineAtom, (snapshot) => snapshot.matches("active"), {
          label: "overdrive hacks active",
        });

        yield* waitForAtom(runtime.registry, wordMetaMachineAtom, (snapshot) => snapshot.matches("ready"), {
          label: "word meta ready",
        });
      }).pipe(
        Effect.ensuring(
          Effect.promise(async () => {
            await mocks.runtime?.dispose();
            mocks.runtime = undefined;
          })
        )
      ),
    // Machine boot + runtime build is heavier than a pure Effect test and the
    // per-wait guards already turn a stuck state into a readable failure
    15_000
  );
});
