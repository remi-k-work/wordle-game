import { afterEach, assert, describe, it } from "@effect/vitest";
import { vi } from "vite-plus/test";
import { Effect, Exit, Fiber } from "effect";
import { SonarPing } from "@/services/sonar-ping";

class FakeControls {
  stopCalls = 0;
  readonly finished: Promise<void>;
  private resolve!: () => void;
  private reject!: (error: unknown) => void;

  constructor() {
    this.finished = new Promise<void>((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
  }

  stop() {
    this.stopCalls += 1;
  }

  finish() {
    this.resolve();
  }

  fail(error: unknown) {
    this.reject(error);
  }
}

const mocks = vi.hoisted(() => ({
  animate: vi.fn<(element: unknown, keyframes: Record<string, unknown>, options: Record<string, unknown>) => FakeControls>(),
}));

vi.mock("motion", () => ({ animate: mocks.animate }));

// Let promise continuations and fiber finalizers run
const settle = Effect.gen(function* () {
  for (let i = 0; i < 20; i++) yield* Effect.yieldNow;
});

const makeElement = () => ({
  style: { transform: "scale(1)", boxShadow: "0 0 1px red", borderColor: "red" },
});

const setup = () => {
  const controls: Array<FakeControls> = [];
  mocks.animate.mockReset();
  mocks.animate.mockImplementation(() => {
    const fakeControls = new FakeControls();
    controls.push(fakeControls);
    return fakeControls;
  });
  const element = makeElement();
  return { controls, element, elementAsHtml: element as unknown as HTMLElement };
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SonarPing", () => {
  it.effect("plays the ping, then the pulse, and stops both while clearing styles when interrupted", () =>
    Effect.gen(function* () {
      const { controls, element, elementAsHtml } = setup();
      const sonarPing = yield* SonarPing;

      const fiber = yield* sonarPing.play(elementAsHtml).pipe(Effect.forkChild);
      yield* settle;

      assert.lengthOf(controls, 1);
      const [ping] = controls;
      assert.lengthOf(mocks.animate.mock.calls, 1);
      assert.strictEqual(mocks.animate.mock.calls[0][0], elementAsHtml);

      ping.finish();
      yield* settle;

      assert.lengthOf(controls, 2);
      const pulse = controls[1];
      assert.strictEqual(ping.stopCalls, 1);

      yield* Fiber.interrupt(fiber);

      assert.strictEqual(pulse.stopCalls, 1);
      assert.deepStrictEqual(element.style, { transform: "", boxShadow: "", borderColor: "" });
    }).pipe(Effect.provide(SonarPing.layer))
  );

  it.effect("stops the ping and clears styles when interrupted before the pulse starts", () =>
    Effect.gen(function* () {
      const { controls, element, elementAsHtml } = setup();
      const sonarPing = yield* SonarPing;

      const fiber = yield* sonarPing.play(elementAsHtml).pipe(Effect.forkChild);
      yield* settle;

      assert.lengthOf(controls, 1);
      const [ping] = controls;

      yield* Fiber.interrupt(fiber);

      assert.strictEqual(ping.stopCalls, 1);
      assert.lengthOf(controls, 1);
      assert.deepStrictEqual(element.style, { transform: "", boxShadow: "", borderColor: "" });
    }).pipe(Effect.provide(SonarPing.layer))
  );

  it.effect("fails with a typed error and clears styles when the ping rejects", () =>
    Effect.gen(function* () {
      const { controls, element, elementAsHtml } = setup();
      const sonarPing = yield* SonarPing;

      const fiber = yield* sonarPing.play(elementAsHtml).pipe(Effect.forkChild);
      yield* settle;

      controls[0].fail(new Error("animation failed"));
      yield* settle;

      const exit = yield* Fiber.await(fiber);
      assert.isTrue(Exit.isFailure(exit));
      assert.strictEqual(controls[0].stopCalls, 1);
      assert.lengthOf(controls, 1);
      assert.deepStrictEqual(element.style, { transform: "", boxShadow: "", borderColor: "" });
    }).pipe(Effect.provide(SonarPing.layer))
  );
});
