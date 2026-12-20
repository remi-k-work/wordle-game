// services, features, and other libraries
import { describe, expect, it, vi } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { withActor } from "@/lib/__tests__/machine-harness";
import { browseChartsMachine } from "..";

// types
import type { Navigate } from "../models";

const DEBOUNCE_MS = 1000;

const makeNavigateSpy = () => {
  // Explicit type parameter mirroring the wrapper's own signature (vitest
  // require-mock-type-parameters)
  const spy = vi.fn<(...args: unknown[]) => void>();
  const navigate: Navigate = (...args: unknown[]) => {
    spy(...args);
  };
  return { spy, navigate };
};

describe("browseChartsMachine", () => {
  it.effect("syncs URL state into context while remaining idle", () =>
    withActor(browseChartsMachine, (h) =>
      Effect.gen(function* () {
        const { spy, navigate } = makeNavigateSpy();

        yield* h.send({ type: "urlSynced", browseCharts: { sl: "Pl" }, navigate });

        expect(h.snapshot().matches("idle")).toBe(true);
        expect(h.snapshot().context.sl).toBe("Pl");
        expect(spy).not.toHaveBeenCalled();
      })
    )
  );

  it.effect("debounces solutionsLanguageChanged before navigating to High Score", () =>
    withActor(browseChartsMachine, (h) =>
      Effect.gen(function* () {
        const { spy, navigate } = makeNavigateSpy();

        yield* h.send({ type: "urlSynced", browseCharts: { sl: "En" }, navigate });
        yield* h.send({ type: "solutionsLanguageChanged", solutionsLanguage: "Pl" });

        expect(h.snapshot().matches("debouncing")).toBe(true);
        expect(h.snapshot().context.sl).toBe("Pl");

        yield* TestClock.adjust(DEBOUNCE_MS - 1);
        expect(h.snapshot().matches("debouncing")).toBe(true);
        expect(spy).not.toHaveBeenCalled();

        yield* TestClock.adjust(1);
        yield* h.waitFor((s) => s.matches("idle"));

        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith("/high-score", { sl: "Pl" });
      })
    )
  );

  it.effect("resets the debounce timer when solutionsLanguageChanged arrives repeatedly", () =>
    withActor(browseChartsMachine, (h) =>
      Effect.gen(function* () {
        const { spy, navigate } = makeNavigateSpy();

        yield* h.send({ type: "urlSynced", browseCharts: { sl: "En" }, navigate });
        yield* h.send({ type: "solutionsLanguageChanged", solutionsLanguage: "Pl" });

        yield* TestClock.adjust(600);
        expect(spy).not.toHaveBeenCalled();

        // A second change resets the 1000ms debounce window
        yield* h.send({ type: "solutionsLanguageChanged", solutionsLanguage: "En" });
        yield* TestClock.adjust(600);
        expect(h.snapshot().matches("debouncing")).toBe(true);
        expect(spy).not.toHaveBeenCalled();

        yield* TestClock.adjust(400);
        yield* h.waitFor((s) => s.matches("idle"));

        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith("/high-score", { sl: "En" });
      })
    )
  );

  it.effect("cancels pending debounced navigation when urlSynced arrives", () =>
    withActor(browseChartsMachine, (h) =>
      Effect.gen(function* () {
        const { spy, navigate } = makeNavigateSpy();

        yield* h.send({ type: "urlSynced", browseCharts: { sl: "En" }, navigate });
        yield* h.send({ type: "solutionsLanguageChanged", solutionsLanguage: "Pl" });
        expect(h.snapshot().matches("debouncing")).toBe(true);

        yield* TestClock.adjust(500);
        yield* h.send({ type: "urlSynced", browseCharts: { sl: "En" }, navigate });
        expect(h.snapshot().matches("idle")).toBe(true);
        expect(h.snapshot().context.sl).toBe("En");

        // Advancing past the original debounce window must not fire stale navigation
        yield* TestClock.adjust(DEBOUNCE_MS);
        expect(spy).not.toHaveBeenCalled();
      })
    )
  );
});
