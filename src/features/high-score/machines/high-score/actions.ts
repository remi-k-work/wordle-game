// services, features, and other libraries
import { Effect } from "effect";
import { Atom } from "effect/reactivity";
import { msg } from "gt-react";
import { ModalPeer } from "@/machines/modal/service";
import { Toast } from "@/services/toast";

// types
import type { ActionImplementations } from "@/lib/machine-setup";
import type { ToastMessage } from "@/services/toast";
import type { Actions } from "./models";

const notify = Effect.fnUntraced(function* (toast: ToastMessage) {
  const { showToast } = yield* Toast;
  yield* Effect.sync(() => showToast(toast));
});

export const actions: ActionImplementations<typeof Actions, ModalPeer | Toast> = {
  onSuccess: () => notify({ title: msg("Score Recorded"), description: msg("Good luck on your next run!") }),
  onNoLongerQualified: () => notify({ type: "error", title: msg("Leaderboard Updated"), description: msg("This score no longer qualifies for the Top 10.") }),
  onFailure: () => notify({ type: "error", title: msg("Submission Failed"), description: msg("Failed to save your score. Please try again later.") }),

  showHighScoreModal: () => Effect.flatMap(ModalPeer, ({ send }) => Atom.set(send, { type: "opened", modalType: "high-score" })),
};
