// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { createEffectLogic } from "@xstate/effect";
import { makeOverdriveHacksMachine } from "@/features/overdrive-hacks/machines/overdrive-hacks";
import { hangLogic, withActor } from "@/lib/__tests__/machine-harness";
import { makeOverdriveHacksDeps } from "./deps";

// types
import type { EffectSourceArgs } from "@xstate/effect";

// Charging the run score is the machine's decision, not the actor's: it spends
// when the actor returns a result and does nothing when the actor yields none.
// A stub EMP actor returns a fixed result, so that decision is observable
// without the actor's atom reads (its domain logic is covered by the
// candidates tests); `hangLogic` keeps the other actors inert.
const empSucceeds = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.succeedSome(["X", "Y", "Z"]));
const empYieldsNone = createEffectLogic((_args: EffectSourceArgs<unknown>) => Effect.succeedNone);

const makeChargingMachine = (applyEmpHackActor: typeof empSucceeds | typeof empYieldsNone) => {
  const { deps } = makeOverdriveHacksDeps();
  const charged: string[] = [];

  const machine = makeOverdriveHacksMachine(deps).provide({
    actions: {
      syncBlockedLetters: () => Effect.void,
      chargeHack: ({ overdriveHackId }: { overdriveHackId: string }) => Effect.sync(() => void charged.push(overdriveHackId)),
      onOverrideHackApplied: () => Effect.void,
      logHackFailure: () => Effect.void,
    },
    actors: {
      applyEmpHackActor,
      applySonarHackActor: hangLogic,
      applyOverrideHackActor: hangLogic,
      fetchOverrideAudioActor: hangLogic,
    },
  });

  return { machine, charged };
};

describe("overdriveHacksMachine hack charging", () => {
  it.effect("charges the run when the hack produces a result", () => {
    const { machine, charged } = makeChargingMachine(empSucceeds);
    return withActor(machine, ({ send, waitFor }) =>
      Effect.gen(function* () {
        yield* send({ type: "puzzleStarted" });
        yield* send({ type: "hackRequested", overdriveHackId: "emp", runScore: 10_000 });

        yield* waitFor((current) => current.context.empNukedLetters.length > 0);

        assert.deepEqual(charged, ["emp"]);
      })
    );
  });

  it.effect("does not charge the run when the hack yields none", () => {
    const { machine, charged } = makeChargingMachine(empYieldsNone);
    return withActor(machine, ({ send, waitFor, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "puzzleStarted" });
        yield* send({ type: "hackRequested", overdriveHackId: "emp", runScore: 10_000 });

        yield* waitFor((current) => current.matches({ active: "ready" }));

        assert.deepEqual(snapshot().context.empNukedLetters, []);
        assert.deepEqual(charged, []);
      })
    );
  });
});
