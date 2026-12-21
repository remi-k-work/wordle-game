import { assert, describe, it } from "@effect/vitest";
import { Effect, Layer, Option } from "effect";
import { overdriveHacksMachine } from "@/features/overdrive-hacks/machines/overdrive-hacks";
import { RpcOverdriveHacksClient } from "@/features/overdrive-hacks/rpc/client";
import { layerFake } from "@/domain/__tests__/rpc-client-fake";
import { withActor } from "@/lib/__tests__/machine-harness";
import {
  makeGameDataPeerFake,
  makeGameSettingsPeerFake,
  makeModalPeerFake,
  makeRunSessionPeerFake,
  makeWordChallengePeerFake,
  makeWordMetaPeerFake,
} from "@/features/game/machines/__tests__/peer-fakes";
import type { RpcClientFake, RpcClientLayer } from "@/domain/__tests__/rpc-client-fake";
import type { OverdriveHackId } from "@/features/overdrive-hacks/domain/models";
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

const OVERRIDE_AUDIO = new Uint8Array([1, 2, 3]);

const makeRpcLayer = (overrides: RpcClientFake<typeof RpcOverdriveHacksClient> = {}) =>
  layerFake(RpcOverdriveHacksClient, {
    fetchOverride: () => Effect.succeedSome("clue"),
    fetchOverrideAudio: () => Effect.succeedNone,
    ...overrides,
  });

const makeTestMachine = (rpcLayer: RpcClientLayer<typeof RpcOverdriveHacksClient> = makeRpcLayer()) => {
  const wordChallenge = makeWordChallengePeerFake();
  const runSession = makeRunSessionPeerFake();
  const modal = makeModalPeerFake();
  const gameData = makeGameDataPeerFake();
  const wordMeta = makeWordMetaPeerFake();
  const settings = makeGameSettingsPeerFake({ solutionsLanguage: "En" });
  const layer = Layer.mergeAll(wordChallenge.layer, runSession.layer, modal.layer, gameData.layer, wordMeta.layer, settings.layer, rpcLayer);

  return {
    layer,
    wordChallengeEvents: wordChallenge.events,
    runSessionEvents: runSession.events,
    modalEvents: modal.events,
  };
};

describe("overdriveHacksMachine", () => {
  it.effect("clears the keyboard block list when a Word Challenge ends", () => {
    const { layer, wordChallengeEvents } = makeTestMachine();
    return withActor(
      overdriveHacksMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });
          yield* send({ type: "puzzleEnded" });

          assert.deepEqual(wordChallengeEvents, [{ type: "blockedLettersChanged", blockedLetters: [] }]);
          assert.isTrue(snapshot().matches("idle"));
        }),
      { layer }
    );
  });

  it.effect("clears the keyboard block list when the solutions language changes", () => {
    const { layer, wordChallengeEvents } = makeTestMachine();
    return withActor(
      overdriveHacksMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });
          yield* send({ type: "solutionsLanguageChanged" });

          assert.deepEqual(wordChallengeEvents, [{ type: "blockedLettersChanged", blockedLetters: [] }]);
          assert.isTrue(snapshot().matches("idle"));
        }),
      { layer }
    );
  });

  it.effect("refuses an unaffordable hack", () => {
    const { layer } = makeTestMachine();
    return withActor(
      overdriveHacksMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "emp", runScore: 0 });
          assert.isTrue(snapshot().matches({ active: "ready" }));
        }),
      { layer }
    );
  });

  it.effect("accepts a hack the run can afford", () => {
    const { layer } = makeTestMachine(makeRpcLayer({ fetchOverride: () => Effect.never }));
    return withActor(
      overdriveHacksMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "override", runScore: OVERDRIVE_HACK_COST("override") });
          assert.isTrue(snapshot().matches({ active: "applyingOverrideHack" }));
        }),
      { layer }
    );
  });

  it.effect("refuses a second hack while one is applying", () => {
    const { layer } = makeTestMachine(makeRpcLayer({ fetchOverride: () => Effect.never }));
    return withActor(
      overdriveHacksMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "override", runScore: 10_000 });
          assert.isTrue(snapshot().matches({ active: "applyingOverrideHack" }));

          yield* send({ type: "hackRequested", overdriveHackId: "sonar", runScore: 10_000 });
          assert.isTrue(snapshot().matches({ active: "applyingOverrideHack" }));
        }),
      { layer }
    );
  });

  it.effect("rejects an unrecognized hack and stays ready", () => {
    const { layer } = makeTestMachine();
    return withActor(
      overdriveHacksMachine,
      ({ send, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "unknown" as OverdriveHackId, runScore: 10_000 });
          assert.isTrue(snapshot().matches({ active: "ready" }));
        }),
      { layer }
    );
  });

  it.effect("syncs blocked letters and charges the run when an EMP hack completes", () => {
    const { layer, wordChallengeEvents, runSessionEvents } = makeTestMachine();
    return withActor(
      overdriveHacksMachine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "emp", runScore: 10_000 });
          yield* waitFor((current) => current.matches({ active: "ready" }) && runSessionEvents.length > 0);

          assert.lengthOf(snapshot().context.empNukedLetters, 3);
          assert.lengthOf(wordChallengeEvents, 1);
          const syncEvent = wordChallengeEvents[0];
          if (syncEvent.type === "blockedLettersChanged") {
            assert.sameMembers([...syncEvent.blockedLetters], ["X", "Y", "Z"]);
          } else {
            assert.fail("expected a blockedLettersChanged event");
          }
          assert.deepEqual(runSessionEvents, [{ type: "runScoreSpent", amount: OVERDRIVE_HACK_COST("emp") }]);
        }),
      { layer }
    );
  });

  it.effect("reveals an unguessed vowel and charges the run when a Sonar hack completes", () => {
    const { layer, runSessionEvents } = makeTestMachine();
    return withActor(
      overdriveHacksMachine,
      ({ send, waitFor, snapshot }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });

          yield* send({ type: "hackRequested", overdriveHackId: "sonar", runScore: 10_000 });
          yield* waitFor((current) => current.matches({ active: "ready" }) && runSessionEvents.length > 0);

          assert.deepEqual(snapshot().context.sonarReveals, [{ vowel: "E", positions: [4] }]);
          assert.deepEqual(runSessionEvents, [{ type: "runScoreSpent", amount: OVERDRIVE_HACK_COST("sonar") }]);
        }),
      { layer }
    );
  });

  it.effect("opens the override modal and charges the run on success, or recovers without charging on failure", () =>
    Effect.gen(function* () {
      const calledWithWords: string[] = [];
      const calledAudioInputs: string[] = [];
      const okSetup = makeTestMachine(
        makeRpcLayer({
          fetchOverride: ({ theSecretWord }) => {
            calledWithWords.push(theSecretWord);
            return Effect.succeedSome("clue");
          },
          fetchOverrideAudio: ({ input }) => {
            calledAudioInputs.push(input);
            return Effect.succeedSome(OVERRIDE_AUDIO);
          },
        })
      );
      yield* withActor(
        overdriveHacksMachine,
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
        { layer: okSetup.layer }
      );

      const failSetup = makeTestMachine(
        makeRpcLayer({
          fetchOverride: () => Effect.die(new Error("boom")),
        })
      );
      yield* withActor(
        overdriveHacksMachine,
        ({ send, waitFor }) =>
          Effect.gen(function* () {
            yield* send({ type: "puzzleStarted" });
            yield* send({ type: "hackRequested", overdriveHackId: "override", runScore: 10_000 });
            yield* waitFor((current) => current.matches({ active: "ready" }) && failSetup.modalEvents.length > 0);

            assert.deepEqual(failSetup.modalEvents, [{ type: "opened", modalType: "override-hack" }]);
            assert.deepEqual(failSetup.runSessionEvents, []);
          }),
        { layer: failSetup.layer }
      );
    })
  );
});
