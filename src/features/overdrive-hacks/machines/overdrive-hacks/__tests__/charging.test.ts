import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { createEffectLogic } from "@xstate/effect";
import { makeOverdriveHacksMachine } from "@/features/overdrive-hacks/machines/overdrive-hacks";
import { hangLogic, withActor } from "@/lib/__tests__/machine-harness";
import { makeOverdriveHacksDeps } from "./deps";
import type { EffectSourceArgs } from "@xstate/effect";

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
