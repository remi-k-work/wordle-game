// services, features, and other libraries
import { Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { GameTelemetry } from "@/features/telemetry/state/telemetry-attributes";
import { RunSessionPeer } from "@/features/game/machines/run-session/service";

// types
import type { ActionArgs, ActionImplementations } from "@/lib/machine-setup";
import type { Actions } from "./models";

export const actions: ActionImplementations<typeof Actions, GameTelemetry | RunSessionPeer> = {
  // Track metrics related to submitting an invalid guess (stream 2 -> global_pulse)
  trackInvalidGuessSubmitted: Effect.fnUntraced(function* () {
    const tracker = yield* TelemetryTracker;
    const { readAttributes } = yield* GameTelemetry;
    yield* tracker.trackInvalidGuessSubmitted(yield* readAttributes);
  }),

  // Track metrics related to submitting a valid guess (stream 2 -> global_pulse)
  trackValidGuessSubmitted: Effect.fnUntraced(function* ({ wordChallenge }: ActionArgs<typeof Actions.trackValidGuessSubmitted.params>) {
    const tracker = yield* TelemetryTracker;
    const { readAttributes } = yield* GameTelemetry;
    yield* tracker.trackValidGuessSubmitted(yield* readAttributes, wordChallenge);
  }),

  // Track metrics related to the event of winning the game (stream 2 -> global_pulse)
  trackWordWon: Effect.fnUntraced(function* ({ wordChallenge }: ActionArgs<typeof Actions.trackWordWon.params>) {
    const runSession = yield* RunSessionPeer;
    const context = yield* Atom.get(runSession.context);
    const tracker = yield* TelemetryTracker;
    const { readAttributes } = yield* GameTelemetry;
    yield* tracker.trackWordWon(yield* readAttributes, context, wordChallenge);
  }),

  // `wordScore` is guaranteed `Some` here (the `wordWon` entry patches it before
  // enqueuing), but the branch is total anyway: an impossible `None` resolves as
  // a no-op instead of a NoSuchElementError that has no recovery
  onWordWon: ({ wordChallenge }) =>
    Effect.flatMap(RunSessionPeer, ({ send }) =>
      Option.match(wordChallenge.wordScore, {
        onNone: () => Effect.void,
        onSome: (wordScore) => Atom.set(send, { type: "wordWon", wordScore }),
      })
    ),

  // Track metrics related to the event of losing the game (stream 2 -> global_pulse)
  trackWordLost: Effect.fnUntraced(function* ({ wordChallenge }: ActionArgs<typeof Actions.trackWordLost.params>) {
    const runSession = yield* RunSessionPeer;
    const context = yield* Atom.get(runSession.context);
    const tracker = yield* TelemetryTracker;
    const { readAttributes } = yield* GameTelemetry;
    yield* tracker.trackWordLost(yield* readAttributes, context, wordChallenge);
  }),

  onWordLost: () => Effect.flatMap(RunSessionPeer, ({ send }) => Atom.set(send, { type: "wordLost" })),
};
