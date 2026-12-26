// services, features, and other libraries
import { Context, Effect, Layer, Schema } from "effect";
import { animate } from "motion";

// constants
import { MOTION_TOKENS } from "@/lib/motion-tokens";

// A rejected animation is modeled as a typed error (not bare `unknown` in the
// error channel) so the failure stays diagnosable through Effect's logging
class SonarPingError extends Schema.TaggedError<SonarPingError, { readonly brand: unique symbol }>()("SonarPingError", {
  cause: Schema.Defect(),
}) {}

const PING_KEYFRAMES = {
  scale: [1, 1.15, 1],
  boxShadow: ["none", "0 0 24px var(--color-accent)", "none"],
  borderColor: ["", "var(--color-accent)", ""],
};
const PING_OPTIONS = { duration: MOTION_TOKENS.duration.slow, ease: MOTION_TOKENS.easing.sharp };
const PULSE_KEYFRAMES = { boxShadow: ["none", "0 0 12px var(--color-accent)", "none"] };
const PULSE_OPTIONS = { duration: MOTION_TOKENS.duration.crawl * 2, repeat: Infinity, ease: "easeInOut" as const };

const startAnimation = (element: HTMLElement, keyframes: typeof PING_KEYFRAMES | typeof PULSE_KEYFRAMES, options: typeof PING_OPTIONS | typeof PULSE_OPTIONS) =>
  Effect.try({
    try: () => animate(element, keyframes, options),
    catch: (cause) => new SonarPingError({ cause }),
  });

const waitForAnimation = (controls: { readonly finished: Promise<unknown> }) =>
  Effect.tryPromise({
    try: () => controls.finished,
    catch: (cause) => new SonarPingError({ cause }),
  }).pipe(Effect.asVoid);

const clearInlineStyles = (element: HTMLElement) =>
  Effect.sync(() => {
    element.style.transform = "";
    element.style.boxShadow = "";
    element.style.borderColor = "";
  });

// Browser-side sonar ping animation: an initial ping followed by an infinite
// pulse. The calling fiber owns the lifecycle, so interrupting it stops both
// animations and clears the element's inline styles
export class SonarPing extends Context.Service<SonarPing>()("SonarPing", {
  make: Effect.succeed({
    play: Effect.fn("SonarPing.play")(
      function* (element: HTMLElement) {
        const ping = yield* startAnimation(element, PING_KEYFRAMES, PING_OPTIONS);
        yield* waitForAnimation(ping).pipe(Effect.ensuring(Effect.sync(() => ping.stop())));

        const pulse = yield* startAnimation(element, PULSE_KEYFRAMES, PULSE_OPTIONS);
        return yield* Effect.never.pipe(Effect.ensuring(Effect.sync(() => pulse.stop())));
      },
      (effect, element) => effect.pipe(Effect.ensuring(clearInlineStyles(element)))
    ),
  } as const),
}) {
  // Production: `make` as-is — browser animation globals are used at call time
  static readonly layer = Layer.effect(this, this.make);
}
