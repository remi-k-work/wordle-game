// services, features, and other libraries
import { assert, describe, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { withActor } from "@/lib/__tests__/machine-harness";
import { browseChartsMachine } from "..";

// types
import type { Navigate } from "../models";

const DEBOUNCE_MS = 1000;

// Records every navigate call's arguments so the debounce assertions can check
// whether — and with what — navigation fired, without a vitest mock
const makeNavigateRecorder = () => {
  const calls: unknown[][] = [];
  const navigate: Navigate = (...args: unknown[]) => {
    calls.push(args);
  };
  return { calls, navigate };
};

describe("browseChartsMachine", () => {
  it.effect("syncs URL state into context while remaining idle", () =>
    withActor(browseChartsMachine, (h) =>
      Effect.gen(function* () {
        const { calls, navigate } = makeNavigateRecorder();

        yield* h.send({ type: "urlSynced", browseCharts: { sl: "Pl" }, navigate });

        assert.isTrue(h.snapshot().matches("idle"));
        assert.strictEqual(h.snapshot().context.sl, "Pl");
        assert.lengthOf(calls, 0);
      })
    )
  );

  it.effect("debounces solutionsLanguageChanged before navigating to High Score", () =>
    withActor(browseChartsMachine, (h) =>
      Effect.gen(function* () {
        const { calls, navigate } = makeNavigateRecorder();

        yield* h.send({ type: "urlSynced", browseCharts: { sl: "En" }, navigate });
        yield* h.send({ type: "solutionsLanguageChanged", solutionsLanguage: "Pl" });

        assert.isTrue(h.snapshot().matches("debouncing"));
        assert.strictEqual(h.snapshot().context.sl, "Pl");

        yield* TestClock.adjust(DEBOUNCE_MS - 1);
        assert.isTrue(h.snapshot().matches("debouncing"));
        assert.lengthOf(calls, 0);

        yield* TestClock.adjust(1);
        yield* h.waitFor((s) => s.matches("idle"));

        assert.lengthOf(calls, 1);
        assert.deepStrictEqual(calls[0], ["/high-score", { sl: "Pl" }]);
      })
    )
  );

  it.effect("resets the debounce timer when solutionsLanguageChanged arrives repeatedly", () =>
    withActor(browseChartsMachine, (h) =>
      Effect.gen(function* () {
        const { calls, navigate } = makeNavigateRecorder();

        yield* h.send({ type: "urlSynced", browseCharts: { sl: "En" }, navigate });
        yield* h.send({ type: "solutionsLanguageChanged", solutionsLanguage: "Pl" });

        yield* TestClock.adjust(600);
        assert.lengthOf(calls, 0);

        // A second change resets the 1000ms debounce window
        yield* h.send({ type: "solutionsLanguageChanged", solutionsLanguage: "En" });
        yield* TestClock.adjust(600);
        assert.isTrue(h.snapshot().matches("debouncing"));
        assert.lengthOf(calls, 0);

        yield* TestClock.adjust(400);
        yield* h.waitFor((s) => s.matches("idle"));

        assert.lengthOf(calls, 1);
        assert.deepStrictEqual(calls[0], ["/high-score", { sl: "En" }]);
      })
    )
  );

  it.effect("cancels pending debounced navigation when urlSynced arrives", () =>
    withActor(browseChartsMachine, (h) =>
      Effect.gen(function* () {
        const { calls, navigate } = makeNavigateRecorder();

        yield* h.send({ type: "urlSynced", browseCharts: { sl: "En" }, navigate });
        yield* h.send({ type: "solutionsLanguageChanged", solutionsLanguage: "Pl" });
        assert.isTrue(h.snapshot().matches("debouncing"));

        yield* TestClock.adjust(500);
        yield* h.send({ type: "urlSynced", browseCharts: { sl: "En" }, navigate });
        assert.isTrue(h.snapshot().matches("idle"));
        assert.strictEqual(h.snapshot().context.sl, "En");

        // Advancing past the original debounce window must not fire stale navigation
        yield* TestClock.adjust(DEBOUNCE_MS);
        assert.lengthOf(calls, 0);
      })
    )
  );
});
