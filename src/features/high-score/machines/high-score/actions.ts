// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { msg } from "gt-react";
import { toastManager } from "@/ui/toastify";

// types
import type { EventFromLogic } from "xstate";
import type { ActionImplementations } from "@/lib/machine-setup";
import type { modalMachine } from "@/machines/modal";
import type { Actions } from "./models";

// The modal is a peer machine; injected rather than imported so a composition
// root can point one game instance's high score at that instance's modal. The
// read type is `unknown` because the action only ever writes the event
export interface HighScoreDeps {
  readonly modalSend: Atom.Writable<unknown, EventFromLogic<typeof modalMachine>>;
}

// One fire-and-forget toast per action outcome, wrapped once so each action below reads as just the copy it shows
const showToast = (options: Parameters<typeof toastManager.add>[0]) => Effect.sync(() => toastManager.add(options));

export const makeHighScoreActions = (deps: HighScoreDeps): ActionImplementations<typeof Actions> => ({
  onSuccess: () => showToast({ title: msg("Score Recorded"), description: msg("Good luck on your next run!") }),
  onNoLongerQualified: () =>
    showToast({ type: "error", title: msg("Leaderboard Updated"), description: msg("This score no longer qualifies for the Top 10.") }),
  onFailure: () => showToast({ type: "error", title: msg("Submission Failed"), description: msg("Failed to save your score. Please try again later.") }),

  showHighScoreModal: () => Atom.set(deps.modalSend, { type: "opened", modalType: "high-score" }),
});
