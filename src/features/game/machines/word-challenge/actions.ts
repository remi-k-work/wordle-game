// services, features, and other libraries
import { Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";

// types
import type { AtomRegistry } from "effect/reactivity";
import type { EventFromLogic } from "xstate";
import type { ActionArgs, ActionImplementations } from "@/lib/machine-setup";
import type { makeRunSessionMachine } from "@/features/game/machines/run-session";
import type { RunSession } from "@/features/game/machines/run-session/models";
import type { TelemetryAttributes } from "@/features/telemetry/services/telemetry-tracker";
import type { Actions } from "./models";

// The word challenge reports a finished word to the run session and reads its
// context for telemetry. Both are injected, so the machine module has no state
// imports and a composition root can point one game instance's challenge at that
// instance's run session.
// The write-only projection of the run session send atom: the actions only ever
// write events, so the read type is `unknown`
type RunSessionSend = Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeRunSessionMachine>>>;

export interface WordChallengeDeps {
  readonly runSessionSnapshot: Atom.Atom<{ readonly context: RunSession }>;
  readonly runSessionSend: RunSessionSend;
  readonly telemetryAttributes: Effect.Effect<TelemetryAttributes, never, AtomRegistry.AtomRegistry>;
}

export const makeWordChallengeActions = (deps: WordChallengeDeps): ActionImplementations<typeof Actions> => ({
  // Track metrics related to submitting an invalid guess (stream 2 -> global_pulse)
  trackInvalidGuessSubmitted: Effect.fnUntraced(function* () {
    const tracker = yield* TelemetryTracker;
    yield* tracker.trackInvalidGuessSubmitted(yield* deps.telemetryAttributes);
  }),

  // Track metrics related to submitting a valid guess (stream 2 -> global_pulse)
  trackValidGuessSubmitted: Effect.fnUntraced(function* ({ wordChallenge }: ActionArgs<typeof Actions.trackValidGuessSubmitted.params>) {
    const tracker = yield* TelemetryTracker;
    yield* tracker.trackValidGuessSubmitted(yield* deps.telemetryAttributes, wordChallenge);
  }),

  // Track metrics related to the event of winning the game (stream 2 -> global_pulse)
  trackWordWon: Effect.fnUntraced(function* ({ wordChallenge }: ActionArgs<typeof Actions.trackWordWon.params>) {
    const { context: runSession } = yield* Atom.get(deps.runSessionSnapshot);
    const tracker = yield* TelemetryTracker;
    yield* tracker.trackWordWon(yield* deps.telemetryAttributes, runSession, wordChallenge);
  }),

  // `wordScore` is guaranteed `Some` here (the `wordWon` entry patches it before
  // enqueuing), but the branch is total anyway: an impossible `None` resolves as
  // a no-op instead of a NoSuchElementError that has no recovery
  onWordWon: ({ wordChallenge }) =>
    Option.match(wordChallenge.wordScore, {
      onNone: () => Effect.void,
      onSome: (wordScore) => Atom.set(deps.runSessionSend, { type: "wordWon", wordScore }),
    }),

  // Track metrics related to the event of losing the game (stream 2 -> global_pulse)
  trackWordLost: Effect.fnUntraced(function* ({ wordChallenge }: ActionArgs<typeof Actions.trackWordLost.params>) {
    const { context: runSession } = yield* Atom.get(deps.runSessionSnapshot);
    const tracker = yield* TelemetryTracker;
    yield* tracker.trackWordLost(yield* deps.telemetryAttributes, runSession, wordChallenge);
  }),

  onWordLost: () => Atom.set(deps.runSessionSend, { type: "wordLost" }),
});
