// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { createActorAtoms } from "@xstate/effect/atom";
import { RpcHighScoreClient } from "@/features/high-score/rpc/client";
import { makeHighScoreMachine } from "@/features/high-score/machines/high-score";
import { createMachineState } from "@/lib/machine-atoms";

// types
import type { HighScoreDeps } from "@/features/high-score/machines/high-score";
import type { SolutionsLanguage } from "@/features/game/domain/models";
import type { RuntimeAtom } from "@/lib/runtime-client";

// The high score machine opens the instance's modal after a submission; the
// leaderboard read stays on the runtime's RPC client.
export const makeHighScoreState = (runtime: typeof RuntimeAtom, deps: HighScoreDeps) => {
  const machine = makeHighScoreMachine(deps);
  const highScoreMachineBag = createActorAtoms(runtime, machine);
  const { snapshot: highScoreMachineAtom, send: highScoreMachineSendAtom } = createMachineState(machine, highScoreMachineBag);

  // Specialized selectors for granular state access and optimized re-renders
  const highScoreNewHighScoreIdAtom = highScoreMachineAtom.pipe(Atom.map((snapshot) => snapshot.context.newHighScoreId));
  const highScoreIsSubmittingAtom = highScoreMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("submitting")));
  const highScoreIsFormVisibleAtom = highScoreMachineAtom.pipe(Atom.map((snapshot) => snapshot.matches("form") || snapshot.matches("submitting")));

  // Atom to fetch the top 10 high scores (5-minute idle TTL like the chart atoms, so remounts within a session reuse the result instead of refetching)
  const top10HighScoresAtom = Atom.family((solutionsLanguage: SolutionsLanguage) =>
    runtime.atom(Effect.flatMap(RpcHighScoreClient, ({ top10HighScores }) => top10HighScores(solutionsLanguage))).pipe(Atom.setIdleTTL("5 minutes"))
  );

  return {
    highScoreMachineAtom,
    highScoreMachineSendAtom,
    highScoreNewHighScoreIdAtom,
    highScoreIsSubmittingAtom,
    highScoreIsFormVisibleAtom,
    top10HighScoresAtom,
  };
};
