// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createEffectLogic } from "@xstate/effect";
import { makeOverdriveHacksMachine } from "@/features/overdrive-hacks/machines/overdrive-hacks";
import { hangLogic, withActor } from "@/lib/__tests__/machine-harness";
import { makeOverdriveHacksDeps } from "./deps";

// types
import type { EffectSourceArgs } from "@xstate/effect";
import type { OverdriveHackId } from "@/features/overdrive-hacks/domain/models";

// constants
import { OVERDRIVE_HACK_COST } from "@/features/overdrive-hacks/domain/constants";

// The hack actors do real RPC work; the hanging machine holds an applying state
// on purpose, while completion/failure tests stub only the actor outcome.
// Recording atoms observe dispatches from `actions.ts` across all three peer seams.
const makeTestMachine = () => {
  const { deps, wordChallengeEvents, runSessionEvents, modalEvents } = makeOverdriveHacksDeps();
  const baseMachine = makeOverdriveHacksMachine(deps);
  const machine = baseMachine.provide({
    actors: {
      applyEmpHackActor: hangLogic,
      applySonarHackActor: hangLogic,
      applyOverrideHackActor: hangLogic,
      fetchOverrideAudioActor: hangLogic,
    },
  });

  return { baseMachine, machine, wordChallengeEvents, runSessionEvents, modalEvents };
};

describe("overdriveHacksMachine", () => {
  it.effect("clears the keyboard block list when a puzzle ends", () => {
    const { machine, wordChallengeEvents } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "puzzleStarted" });
        yield* send({ type: "puzzleEnded" });

        expect(wordChallengeEvents).toEqual([{ type: "blockedLettersChanged", blockedLetters: [] }]);
        expect(snapshot().matches("idle")).toBe(true);
      })
    );
  });

  it.effect("clears the keyboard block list when the solutions language changes", () => {
    const { machine, wordChallengeEvents } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "puzzleStarted" });
        yield* send({ type: "solutionsLanguageChanged" });

        expect(wordChallengeEvents).toEqual([{ type: "blockedLettersChanged", blockedLetters: [] }]);
        expect(snapshot().matches("idle")).toBe(true);
      })
    );
  });

  it.effect("refuses an unaffordable hack", () => {
    const { machine } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "puzzleStarted" });

        yield* send({ type: "hackRequested", overdriveHackId: "emp", runScore: 0 });
        expect(snapshot().matches({ active: "ready" })).toBe(true);
      })
    );
  });

  it.effect("accepts a hack the run can afford", () => {
    const { machine } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "puzzleStarted" });

        yield* send({ type: "hackRequested", overdriveHackId: "emp", runScore: OVERDRIVE_HACK_COST("emp") });
        expect(snapshot().matches({ active: "applyingEmpHack" })).toBe(true);
      })
    );
  });

  it.effect("refuses a second hack while one is applying", () => {
    const { machine } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "puzzleStarted" });

        yield* send({ type: "hackRequested", overdriveHackId: "emp", runScore: 10_000 });
        expect(snapshot().matches({ active: "applyingEmpHack" })).toBe(true);

        // No concurrent hacks: a request while applying is ignored
        yield* send({ type: "hackRequested", overdriveHackId: "sonar", runScore: 10_000 });
        expect(snapshot().matches({ active: "applyingEmpHack" })).toBe(true);
      })
    );
  });

  it.effect("rejects an unrecognized hack and stays ready", () => {
    const { machine } = makeTestMachine();
    return withActor(machine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "puzzleStarted" });

        // An unknown id has no cost, so the affordability guard rejects it before
        // classification; the machine never leaves `ready`
        yield* send({ type: "hackRequested", overdriveHackId: "unknown" as OverdriveHackId, runScore: 10_000 });
        expect(snapshot().matches({ active: "ready" })).toBe(true);
      })
    );
  });

  it.effect("syncs blocked letters and charges the run when an EMP hack completes", () => {
    const { baseMachine, wordChallengeEvents, runSessionEvents } = makeTestMachine();
    const empMachine = baseMachine.provide({
      actors: {
        applyEmpHackActor: createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.succeedSome(["Z", "X"])),
        applySonarHackActor: hangLogic,
        applyOverrideHackActor: hangLogic,
        fetchOverrideAudioActor: hangLogic,
      },
    });
    return withActor(empMachine, ({ send, waitFor }) =>
      Effect.gen(function* () {
        yield* send({ type: "puzzleStarted" });

        yield* send({ type: "hackRequested", overdriveHackId: "emp", runScore: 10_000 });
        yield* waitFor((current) => current.matches({ active: "ready" }) && runSessionEvents.length > 0);

        expect(wordChallengeEvents).toEqual([{ type: "blockedLettersChanged", blockedLetters: ["Z", "X"] }]);
        expect(runSessionEvents).toEqual([{ type: "runScoreSpent", amount: OVERDRIVE_HACK_COST("emp") }]);
      })
    );
  });

  it.effect("opens the override modal and charges the run on success, or recovers without charging on failure", () =>
    Effect.gen(function* () {
      const okSetup = makeTestMachine();
      const overrideOkMachine = okSetup.baseMachine.provide({
        actors: {
          applyEmpHackActor: hangLogic,
          applySonarHackActor: hangLogic,
          applyOverrideHackActor: createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.succeedSome("clue")),
          fetchOverrideAudioActor: createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.succeedNone),
        },
      });
      yield* withActor(overrideOkMachine, ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });
          yield* send({ type: "hackRequested", overdriveHackId: "override", runScore: 10_000 });
          yield* waitFor((current) => current.matches({ active: "ready" }) && okSetup.modalEvents.length > 0);

          expect(okSetup.modalEvents).toEqual([{ type: "opened", modalType: "override-hack" }]);
          expect(okSetup.runSessionEvents).toEqual([{ type: "runScoreSpent", amount: OVERDRIVE_HACK_COST("override") }]);
        })
      );

      const failSetup = makeTestMachine();
      const overrideFailMachine = failSetup.baseMachine.provide({
        actors: {
          applyEmpHackActor: hangLogic,
          applySonarHackActor: hangLogic,
          applyOverrideHackActor: createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.die(new Error("boom"))),
          fetchOverrideAudioActor: hangLogic,
        },
      });
      yield* withActor(overrideFailMachine, ({ send, waitFor }) =>
        Effect.gen(function* () {
          yield* send({ type: "puzzleStarted" });
          yield* send({ type: "hackRequested", overdriveHackId: "override", runScore: 10_000 });
          yield* waitFor((current) => current.matches({ active: "ready" }) && failSetup.modalEvents.length > 0);

          expect(failSetup.modalEvents).toEqual([{ type: "opened", modalType: "override-hack" }]);
          expect(failSetup.runSessionEvents).toEqual([]);
        })
      );
    })
  );
});
