// services, features, and other libraries
import { DateTime, Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";

// types
import type { AtomRegistry } from "effect/reactivity";
import type { EventFromLogic } from "xstate";
import type { ActionArgs, ActionImplementations } from "@/lib/machine-setup";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { makeHighScoreMachine } from "@/features/high-score/machines/high-score";
import type { GameCommandsProvider } from "@/features/game/machines/protocol";
import type { TelemetryAttributes } from "@/features/telemetry/services/telemetry-tracker";
import type { Actions, RunResult } from "./models";

// The run session is the run core's hub: it owns the completed-run summary, reads
// the instance settings and notifies its high score, and fans out through the
// instance commands. All of it is injected, so the machine module has no state
// imports and a composition root can point one game instance's run session at
// that instance.
// The write-only projection of the high score send atom: the action only ever
// writes the event, so the read type is `unknown`
type HighScoreSend = Atom.Writable<unknown, EventFromLogic<ReturnType<typeof makeHighScoreMachine>>>;

export interface RunSessionDeps {
  readonly runResult: Atom.Writable<Option.Option<RunResult>, Option.Option<RunResult>>;
  readonly settingsSolutionsLanguage: Atom.Atom<SolutionsLanguage>;
  readonly highScoreSend: HighScoreSend;
  readonly commands: GameCommandsProvider;
  readonly telemetryAttributes: Effect.Effect<TelemetryAttributes, never, AtomRegistry.AtomRegistry>;
}

export const makeRunSessionActions = (deps: RunSessionDeps): ActionImplementations<typeof Actions> => ({
  // The completed-run summary belongs to the result UI, not durable storage: clearing it is an atom write
  clearFinishedRun: () => Atom.set(deps.runResult, Option.none()),

  // Track metrics related to the action of starting a new run (stream 2 -> global_pulse)
  trackStartedNewRun: Effect.fnUntraced(function* () {
    const tracker = yield* TelemetryTracker;
    yield* tracker.trackStartedNewRun(yield* deps.telemetryAttributes);
  }),

  // Build the immutable completed-run summary; `runId` is present by invariant for any active run,
  // so the Option lift cannot fail in practice (its typed failure still rides the machine's error channel).
  // Explicit param type: unlike a plain arrow, the generator passed to
  // Effect.fnUntraced gets no contextual typing from the actions record
  saveFinishedRun: Effect.fnUntraced(function* ({ runSession, deathReason }: ActionArgs<typeof Actions.saveFinishedRun.params>) {
    const now = yield* DateTime.now;
    const runId = yield* Effect.fromOption(runSession.runId);
    const createdAt = Option.getOrElse(runSession.createdAt, () => now);
    yield* Atom.set(deps.runResult, Option.some({ runId, createdAt, finishedAt: now, runScore: runSession.runScore, streak: runSession.streak, deathReason }));
  }),

  // Track metrics related to the action of forfeiting a run (stream 2 -> global_pulse)
  trackForfeitedRun: Effect.fnUntraced(function* ({ runSession, wordChallenge }: ActionArgs<typeof Actions.trackForfeitedRun.params>) {
    const tracker = yield* TelemetryTracker;
    yield* tracker.trackForfeitedRun(yield* deps.telemetryAttributes, runSession, wordChallenge);
  }),

  // Notify high score machine that a run has finished
  onRunFinished: Effect.fnUntraced(function* ({ runSession }: ActionArgs<typeof Actions.onRunFinished.params>) {
    const solutionsLanguage = yield* Atom.get(deps.settingsSolutionsLanguage);
    yield* Atom.set(deps.highScoreSend, {
      type: "runFinished",
      runScore: runSession.runScore,
      streak: runSession.streak,
      solutionsLanguage,
    });
  }),

  // The cross-machine fan-outs live in the instance commands, so the run
  // session's own action bodies stay limited to its telemetry, result, and
  // high-score duties
  requestNextWord: () => deps.commands().requestNextWord,
  endPuzzle: () => deps.commands().endPuzzle,
  forfeitRun: () => deps.commands().forfeitRun,
});
