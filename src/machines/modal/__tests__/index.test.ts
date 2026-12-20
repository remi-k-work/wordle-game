// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { modalMachine } from "@/machines/modal";
import { withActor } from "@/lib/__tests__/machine-harness";

describe("modalMachine", () => {
  it.effect("opens the requested modal and closes on demand", () =>
    withActor(modalMachine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "opened", modalType: "help" });
        assert.isTrue(snapshot().matches("help"));

        yield* send({ type: "opened", modalType: "status" });
        assert.isTrue(snapshot().matches("status"));

        yield* send({ type: "closed" });
        assert.isTrue(snapshot().matches("closed"));
      })
    )
  );

  it.effect("switches directly between two open modals", () =>
    withActor(modalMachine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "opened", modalType: "high-score" });
        yield* send({ type: "opened", modalType: "override-hack" });

        assert.isTrue(snapshot().matches("override-hack"));
      })
    )
  );
});
