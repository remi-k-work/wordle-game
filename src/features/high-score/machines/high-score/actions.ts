// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { msg } from "gt-react";

// types
import type { EventFromLogic } from "xstate";
import type { ActionImplementations } from "@/lib/machine-setup";
import type { modalMachine } from "@/machines/modal";
import type { Actions } from "./models";

// The subset of the shared toast manager's options this machine uses. A plain
// sink keeps the UI runtime (Base UI + React) out of this module and lets a test
// observe the notifications without a browser
export interface HighScoreToast {
  readonly type?: "error";
  readonly title: string;
  readonly description: string;
}

export type ShowToast = (toast: HighScoreToast) => void;

// The modal is a peer machine and the toast is an imperative side effect; both are
// injected rather than imported, so a composition root can point one game
// instance's high score at that instance's UI. The read type is `unknown` because
// the action only ever writes the event
export interface HighScoreDeps {
  readonly modalSend: Atom.Writable<unknown, EventFromLogic<typeof modalMachine>>;
  readonly showToast: ShowToast;
}

export const makeHighScoreActions = (deps: HighScoreDeps): ActionImplementations<typeof Actions> => {
  // One fire-and-forget toast per action outcome, wrapped once so each action below reads as just the copy it shows
  const showToast = (toast: HighScoreToast) => Effect.sync(() => deps.showToast(toast));

  return {
    onSuccess: () => showToast({ title: msg("Score Recorded"), description: msg("Good luck on your next run!") }),
    onNoLongerQualified: () =>
      showToast({ type: "error", title: msg("Leaderboard Updated"), description: msg("This score no longer qualifies for the Top 10.") }),
    onFailure: () => showToast({ type: "error", title: msg("Submission Failed"), description: msg("Failed to save your score. Please try again later.") }),

    showHighScoreModal: () => Atom.set(deps.modalSend, { type: "opened", modalType: "high-score" }),
  };
};
