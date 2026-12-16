// services, features, and other libraries
import { Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { telemetryAttributes } from "@/features/telemetry/state/telemetry-attributes";
import { runSessionMachineAtom, runSessionMachineSendAtom } from "@/features/game/state/run-session";

// types
import type { EventFromLogic, SnapshotFrom } from "xstate";
import type { ActionArgs, ActionImplementations } from "@/lib/machine-setup";
import type { runSessionMachine } from "@/features/game/machines/run-session";
import type { Actions } from "./models";

// The word challenge reports a finished word to the run session; injected rather
// than imported so a composition root can point one game instance's challenge at
// that instance's run session. Production keeps the module-scope atoms, resolved
// when an action runs because the run session state imports back into this one
// and would otherwise be seen mid-evaluation (see the cycle note in `commands.ts`)

// The write-only projection of the run session send atom: the actions only ever
// write events, so the read type is `unknown`
type RunSessionSend = Atom.Writable<unknown, EventFromLogic<typeof runSessionMachine>>;

export interface WordChallengeDeps {
  readonly runSessionSnapshot?: Atom.Atom<SnapshotFrom<typeof runSessionMachine>>;
  readonly runSessionSend?: RunSessionSend;
}

export const makeWordChallengeActions = (deps: WordChallengeDeps): ActionImplementations<typeof Actions> => ({
  // Track metrics related to submitting an invalid guess (stream 2 -> global_pulse)
  trackInvalidGuessSubmitted: Effect.fnUntraced(function* () {
    const tracker = yield* TelemetryTracker;
    yield* tracker.trackInvalidGuessSubmitted(yield* telemetryAttributes());
  }),

  // Track metrics related to submitting a valid guess (stream 2 -> global_pulse)
  trackValidGuessSubmitted: Effect.fnUntraced(function* ({ wordChallenge }: ActionArgs<typeof Actions.trackValidGuessSubmitted.params>) {
    const tracker = yield* TelemetryTracker;
    yield* tracker.trackValidGuessSubmitted(yield* telemetryAttributes(), wordChallenge);
  }),

  // Track metrics related to the event of winning the game (stream 2 -> global_pulse)
  trackWordWon: Effect.fnUntraced(function* ({ wordChallenge }: ActionArgs<typeof Actions.trackWordWon.params>) {
    const { context: runSession } = yield* Atom.get(deps.runSessionSnapshot ?? runSessionMachineAtom);
    const tracker = yield* TelemetryTracker;
    yield* tracker.trackWordWon(yield* telemetryAttributes(), runSession, wordChallenge);
  }),

  // `wordScore` is guaranteed `Some` here (the `wordWon` entry patches it before
  // enqueuing), but the branch is total anyway: an impossible `None` resolves as
  // a no-op instead of a NoSuchElementError that has no recovery
  onWordWon: ({ wordChallenge }) =>
    Option.match(wordChallenge.wordScore, {
      onNone: () => Effect.void,
      onSome: (wordScore) => {
        const runSessionSend: RunSessionSend = deps.runSessionSend ?? runSessionMachineSendAtom;
        return Atom.set(runSessionSend, { type: "wordWon", wordScore });
      },
    }),

  // Track metrics related to the event of losing the game (stream 2 -> global_pulse)
  trackWordLost: Effect.fnUntraced(function* ({ wordChallenge }: ActionArgs<typeof Actions.trackWordLost.params>) {
    const { context: runSession } = yield* Atom.get(deps.runSessionSnapshot ?? runSessionMachineAtom);
    const tracker = yield* TelemetryTracker;
    yield* tracker.trackWordLost(yield* telemetryAttributes(), runSession, wordChallenge);
  }),

  onWordLost: () => {
    const runSessionSend: RunSessionSend = deps.runSessionSend ?? runSessionMachineSendAtom;
    return Atom.set(runSessionSend, { type: "wordLost" });
  },
});
