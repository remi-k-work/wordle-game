// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect, Option } from "effect";
import { makeOverdriveHacksMachine } from "@/features/overdrive-hacks/machines/overdrive-hacks";
import { RpcOverdriveHacksClient } from "@/features/overdrive-hacks/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { withActor } from "@/lib/__tests__/machine-harness";
import { makeOverdriveHacksDeps } from "./deps";

// types
import type { RpcClientFake } from "@/domain/__tests__/rpc-client-fake";
import type { OverdriveHackId } from "@/features/overdrive-hacks/domain/models";

// constants
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

// The real actors read the seeded Word Challenge state atoms and call
// `RpcOverdriveHacksClient` for Override clues and audio. Stubbing only the
// RPC client via `layerFake` exercises the machine, actions, and actors end to end.
const OVERRIDE_AUDIO = new Uint8Array([1, 2, 3]);

const makeRpcLayer = (overrides: RpcClientFake<typeof RpcOverdriveHacksClient> = {}) =>
  layerFake(RpcOverdriveHacksClient, {
    fetchOverride: () => Effect.succeedSome("clue"),
    fetchOverrideAudio: () => Effect.succeedNone,
    ...overrides,
  });

describe("overdriveHacksMachine", () => {
  it.effect("clears the keyboard block list when a puzzle ends", () => {
    const { deps, wordChallengeEvents } = makeOverdriveHacksDeps();
    return withActor(
      makeOverdriveHacksMachine(deps),
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });
          yield* send({ type: "puzzleEnded" });

          assert.deepEqual(wordChallengeEvents, [{ type: "blockedLettersChanged", blockedLetters: [] }]);
          assert.isTrue(snapshot().matches("idle"));
        }),
      { layer: makeRpcLayer() }
    );
  });

  it.effect("clears the keyboard block list when the solutions language changes", () => {
    const { deps, wordChallengeEvents } = makeOverdriveHacksDeps();
    return withActor(
      makeOverdriveHacksMachine(deps),
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });
          yield* send({ type: "solutionsLanguageChanged" });

          assert.deepEqual(wordChallengeEvents, [{ type: "blockedLettersChanged", blockedLetters: [] }]);
          assert.isTrue(snapshot().matches("idle"));
        }),
      { layer: makeRpcLayer() }
    );
  });

  it.effect("refuses an unaffordable hack", () => {
    const { deps } = makeOverdriveHacksDeps();
    return withActor(
      makeOverdriveHacksMachine(deps),
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "emp", runScore: 0 });
          assert.isTrue(snapshot().matches({ active: "ready" }));
        }),
      { layer: makeRpcLayer() }
    );
  });

  it.effect("accepts a hack the run can afford", () => {
    const { deps } = makeOverdriveHacksDeps();
    return withActor(
      makeOverdriveHacksMachine(deps),
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "override", runScore: OVERDRIVE_HACK_COST("override") });
          assert.isTrue(snapshot().matches({ active: "applyingOverrideHack" }));
        }),
      { layer: makeRpcLayer({ fetchOverride: () => Effect.never }) }
    );
  });

  it.effect("refuses a second hack while one is applying", () => {
    const { deps } = makeOverdriveHacksDeps();
    return withActor(
      makeOverdriveHacksMachine(deps),
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "override", runScore: 10_000 });
          assert.isTrue(snapshot().matches({ active: "applyingOverrideHack" }));

          // No concurrent hacks: a request while applying is ignored
          yield* send({ type: "hackRequested", overdriveHackId: "sonar", runScore: 10_000 });
          assert.isTrue(snapshot().matches({ active: "applyingOverrideHack" }));
        }),
      { layer: makeRpcLayer({ fetchOverride: () => Effect.never }) }
    );
  });

  it.effect("rejects an unrecognized hack and stays ready", () => {
    const { deps } = makeOverdriveHacksDeps();
    return withActor(
      makeOverdriveHacksMachine(deps),
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          // An unknown id has no cost, so the affordability guard rejects it before
          // classification; the machine never leaves `ready`
          yield* send({ type: "hackRequested", overdriveHackId: "unknown" as OverdriveHackId, runScore: 10_000 });
          assert.isTrue(snapshot().matches({ active: "ready" }));
        }),
      { layer: makeRpcLayer() }
    );
  });

  it.effect("syncs blocked letters and charges the run when an EMP hack completes", () => {
    const { deps, wordChallengeEvents, runSessionEvents } = makeOverdriveHacksDeps();
    return withActor(
      makeOverdriveHacksMachine(deps),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "emp", runScore: 10_000 });
          yield* waitFor((current) => current.matches({ active: "ready" }) && runSessionEvents.length > 0);

          assert.lengthOf(snapshot().context.empNukedLetters, 3);
          // `assert.deepEqual` does not honor vitest's asymmetric matchers, so the
          // shuffled block list is checked with `sameMembers` after narrowing the event
          assert.lengthOf(wordChallengeEvents, 1);
          const syncEvent = wordChallengeEvents[0];
          if (syncEvent.type === "blockedLettersChanged") {
            assert.sameMembers([...syncEvent.blockedLetters], ["X", "Y", "Z"]);
          } else {
            assert.fail("expected a blockedLettersChanged event");
          }
          assert.deepEqual(runSessionEvents, [{ type: "runScoreSpent", amount: OVERDRIVE_HACK_COST("emp") }]);
        }),
      { layer: makeRpcLayer() }
    );
  });

  it.effect("reveals an unguessed vowel and charges the run when a Sonar hack completes", () => {
    const { deps, runSessionEvents } = makeOverdriveHacksDeps();
    return withActor(
      makeOverdriveHacksMachine(deps),
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "sonar", runScore: 10_000 });
          yield* waitFor((current) => current.matches({ active: "ready" }) && runSessionEvents.length > 0);

          assert.deepEqual(snapshot().context.sonarReveals, [{ vowel: "E", positions: [4] }]);
          assert.deepEqual(runSessionEvents, [{ type: "runScoreSpent", amount: OVERDRIVE_HACK_COST("sonar") }]);
        }),
      { layer: makeRpcLayer() }
    );
  });

  it.effect("opens the override modal and charges the run on success, or recovers without charging on failure", () =>
    Effect.gen(function* () {
      const okSetup = makeOverdriveHacksDeps();
      const calledWithWords: string[] = [];
      const calledAudioInputs: string[] = [];
      yield* withActor(
        makeOverdriveHacksMachine(okSetup.deps),
        ({ send, waitFor, snapshot }) =>
          Effect.gen(function* () {
            yield* send({ type: "puzzleStarted" });
            yield* send({ type: "hackRequested", overdriveHackId: "override", runScore: 10_000 });
            yield* waitFor(
              (current) => current.matches({ active: "ready" }) && okSetup.modalEvents.length > 0 && Option.isSome(current.context.theOverrideAudio)
            );

            assert.deepEqual(calledWithWords, ["APPLE"]);
            assert.deepEqual(calledAudioInputs, ["clue"]);
            assert.deepEqual(Option.getOrThrow(snapshot().context.theOverrideAudio), OVERRIDE_AUDIO);
            assert.deepEqual(okSetup.modalEvents, [{ type: "opened", modalType: "override-hack" }]);
            assert.deepEqual(okSetup.runSessionEvents, [{ type: "runScoreSpent", amount: OVERDRIVE_HACK_COST("override") }]);
          }),
        {
          layer: makeRpcLayer({
            fetchOverride: ({ theSecretWord }) => {
              calledWithWords.push(theSecretWord);
              return Effect.succeedSome("clue");
            },
            fetchOverrideAudio: ({ input }) => {
              calledAudioInputs.push(input);
              return Effect.succeedSome(OVERRIDE_AUDIO);
            },
          }),
        }
      );

      const failSetup = makeOverdriveHacksDeps();
      yield* withActor(
        makeOverdriveHacksMachine(failSetup.deps),
        ({ send, waitFor }) =>
          Effect.gen(function* () {
            yield* send({ type: "puzzleStarted" });
            yield* send({ type: "hackRequested", overdriveHackId: "override", runScore: 10_000 });
            yield* waitFor((current) => current.matches({ active: "ready" }) && failSetup.modalEvents.length > 0);

            assert.deepEqual(failSetup.modalEvents, [{ type: "opened", modalType: "override-hack" }]);
            assert.deepEqual(failSetup.runSessionEvents, []);
          }),
        {
          layer: makeRpcLayer({
            fetchOverride: () => Effect.die(new Error("boom")),
          }),
        }
      );
    })
  );
});
