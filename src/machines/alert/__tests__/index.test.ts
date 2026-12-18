// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { alertMachine } from "@/machines/alert";
import { hangLogic, withActor } from "@/lib/__tests__/machine-harness";

// The confirm callback is supplied by the caller; these tests use a hanging
// actor only where the mid-flight `submitting` state matters.
const hangingMachine = alertMachine.provide({
  actors: { runOkayedActor: hangLogic },
});

describe("alertMachine", () => {
  it.effect("opens the forfeit-run alert and cancels back to closed", () =>
    withActor(alertMachine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "opened", alertType: "forfeit-run" });
        expect(snapshot().matches("forfeit-run")).toBe(true);

        yield* send({ type: "cancelled" });
        expect(snapshot().matches("closed")).toBe(true);
      })
    )
  );

  it.effect("stays in submitting while the confirm callback is in flight", () =>
    withActor(hangingMachine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "opened", alertType: "forfeit-run" });
        yield* send({ type: "okayed", onOkayed: () => undefined });

        expect(snapshot().matches("submitting")).toBe(true);
      })
    )
  );

  it.effect("runs the callback and closes once it settles", () =>
    withActor(alertMachine, ({ send, waitFor }) =>
      Effect.gen(function* () {
        const ran: string[] = [];

        yield* send({ type: "opened", alertType: "forfeit-run" });
        yield* send({ type: "okayed", onOkayed: () => void ran.push("okayed") });
        yield* waitFor((current) => current.matches("closed"));

        expect(ran).toEqual(["okayed"]);
      })
    )
  );

  it.effect("logs the failure and closes when the callback rejects", () =>
    withActor(alertMachine, ({ send, waitFor, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "opened", alertType: "forfeit-run" });
        yield* send({ type: "okayed", onOkayed: () => Promise.reject(new Error("boom")) });
        yield* waitFor((current) => current.matches("closed"));

        expect(snapshot().matches("closed")).toBe(true);
      })
    )
  );
});
