// services, features, and other libraries
import { DateTime, Effect, Option } from "effect";
import { Atom } from "effect/reactivity";
import { TelemetryTracker } from "@/features/telemetry/services/telemetry-tracker";
import { GameTelemetry } from "@/features/telemetry/state/telemetry-attributes";
import { GameCommands } from "@/features/game/machines/protocol";
import { GameSettingsPeer } from "@/features/settings/machines/game-settings/service";
import { HighScorePeer } from "@/features/high-score/machines/high-score/service";
import { RunSessionPeer } from "./service";

// types
import type { ActionArgs, ActionImplementations } from "@/lib/machine-setup";
import type { Actions } from "./models";

export const actions: ActionImplementations<typeof Actions, RunSessionPeer | GameTelemetry | GameCommands | GameSettingsPeer | HighScorePeer> = {
  // The completed-run summary belongs to the result UI, not durable storage: clearing it is an atom write
  clearFinishedRun: () => Effect.flatMap(RunSessionPeer, ({ runResult }) => Atom.set(runResult, Option.none())),

  // Track metrics related to the action of starting a new run (stream 2 -> global_pulse)
  trackStartedNewRun: Effect.fnUntraced(function* () {
    const tracker = yield* TelemetryTracker;
    const { readAttributes } = yield* GameTelemetry;
    yield* tracker.trackStartedNewRun(yield* readAttributes);
  }),

  // Build the immutable completed-run summary; `runId` is present by invariant for any active run,
  // so the Option lift cannot fail in practice (its typed failure still rides the machine's error channel).
  // Explicit param type: unlike a plain arrow, the generator passed to
  // Effect.fnUntraced gets no contextual typing from the actions record
  saveFinishedRun: Effect.fnUntraced(function* ({ runSession, deathReason }: ActionArgs<typeof Actions.saveFinishedRun.params>) {
    const { runResult } = yield* RunSessionPeer;
    const now = yield* DateTime.now;
    const runId = yield* Effect.fromOption(runSession.runId);
    const createdAt = Option.getOrElse(runSession.createdAt, () => now);
    yield* Atom.set(runResult, Option.some({ runId, createdAt, finishedAt: now, runScore: runSession.runScore, streak: runSession.streak, deathReason }));
  }),

  // Track metrics related to the action of forfeiting a run (stream 2 -> global_pulse)
  trackForfeitedRun: Effect.fnUntraced(function* ({ runSession, wordChallenge }: ActionArgs<typeof Actions.trackForfeitedRun.params>) {
    const tracker = yield* TelemetryTracker;
    const { readAttributes } = yield* GameTelemetry;
    yield* tracker.trackForfeitedRun(yield* readAttributes, runSession, wordChallenge);
  }),

  // Notify high score machine that a run has finished
  onRunFinished: Effect.fnUntraced(function* ({ runSession }: ActionArgs<typeof Actions.onRunFinished.params>) {
    const settings = yield* GameSettingsPeer;
    const highScore = yield* HighScorePeer;
    const solutionsLanguage = yield* Atom.get(settings.solutionsLanguage);
    yield* Atom.set(highScore.send, {
      type: "runFinished",
      runScore: runSession.runScore,
      streak: runSession.streak,
      solutionsLanguage,
    });
  }),

  // The cross-machine fan-outs live in the instance commands, so the run
  // session's own action bodies stay limited to its telemetry, result, and
  // high-score duties
  requestNextWord: () => Effect.flatMap(GameCommands, (commands) => commands.requestNextWord),
  endPuzzle: () => Effect.flatMap(GameCommands, (commands) => commands.endPuzzle),
  forfeitRun: () => Effect.flatMap(GameCommands, (commands) => commands.forfeitRun),
};
