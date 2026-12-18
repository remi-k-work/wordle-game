// services, features, and other libraries
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { modalMachine } from "@/machines/modal";
import { withActor } from "@/lib/__tests__/machine-harness";

describe("modalMachine", () => {
  it.effect("opens the requested modal and closes on demand", () =>
    withActor(modalMachine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "opened", modalType: "help" });
        expect(snapshot().matches("help")).toBe(true);

        yield* send({ type: "opened", modalType: "status" });
        expect(snapshot().matches("status")).toBe(true);

        yield* send({ type: "closed" });
        expect(snapshot().matches("closed")).toBe(true);
      })
    )
  );

  it.effect("switches directly between two open modals", () =>
    withActor(modalMachine, ({ send, snapshot }) =>
      Effect.gen(function* () {
        yield* send({ type: "opened", modalType: "high-score" });
        yield* send({ type: "opened", modalType: "override-hack" });

        expect(snapshot().matches("override-hack")).toBe(true);
      })
    )
  );
});
