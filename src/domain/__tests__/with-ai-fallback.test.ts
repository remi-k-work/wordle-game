import { assert, describe, it } from "@effect/vitest";
import { Cause, Effect, Exit, Fiber, Logger, Option } from "effect";
import { withAiFallback, AiSwitch } from "../helpers.server";

describe("withAiFallback", () => {
  it.effect("degrades a typed failure to None", () =>
    Effect.gen(function* () {
      const result = yield* withAiFallback(Effect.fail("AiProviderError"), Effect.succeedNone);

      assert.deepStrictEqual(result, Option.none());
    })
  );

  it.effect("degrades a defect to None (the recovery is cause-based, not error-based)", () =>
    Effect.gen(function* () {
      const result = yield* withAiFallback(Effect.die(new Error("unexpected defect")), Effect.succeedNone);

      assert.deepStrictEqual(result, Option.none());
    })
  );

  it.effect("preserves a successful generation", () =>
    Effect.gen(function* () {
      const result = yield* withAiFallback(Effect.succeedSome("a perfectly good riddle"), Effect.succeedNone);

      assert.deepStrictEqual(result, Option.some("a perfectly good riddle"));
    })
  );

  it.effect("serves the fallback without running the generation when the AI switch is off", () =>
    Effect.gen(function* () {
      let generated = false;

      const result = yield* withAiFallback(
        Effect.sync(() => {
          generated = true;
          return Option.some("generated");
        }),
        Effect.succeedSome("fallback")
      );

      assert.deepStrictEqual(result, Option.some("fallback"));
      assert.isFalse(generated);
    }).pipe(Effect.provideService(AiSwitch, "off"))
  );

  it.effect("lets a pure interruption propagate instead of degrading", () =>
    Effect.gen(function* () {
      const fiber = yield* Effect.forkChild(withAiFallback(Effect.interrupt, Effect.succeedNone));

      const exit = yield* Fiber.await(fiber);
      assert.isTrue(Exit.isFailure(exit));
      if (!Exit.isFailure(exit)) return;
      assert.isTrue(Cause.hasInterrupts(exit.cause));
    })
  );

  it.effect("logs exactly the failures it recovers, and no cancellation", () =>
    Effect.gen(function* () {
      let logCount = 0;
      const Recorder = Logger.make<unknown, void>(() => {
        logCount += 1;
      });

      const runUnderRecorder = <A, E>(program: Effect.Effect<A, E, never>) =>
        Effect.gen(function* () {
          const fiber = yield* Effect.forkChild(program);
          return yield* Fiber.await(fiber);
        }).pipe(Effect.provide(Logger.layer([Recorder])));

      yield* runUnderRecorder(withAiFallback(Effect.fail("AiProviderError"), Effect.succeedNone));
      assert.strictEqual(logCount, 1);

      logCount = 0;
      const exit = yield* runUnderRecorder(withAiFallback(Effect.interrupt, Effect.succeedNone));
      assert.isTrue(Exit.isFailure(exit));
      assert.strictEqual(logCount, 0);
    })
  );
});
