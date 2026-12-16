// services, features, and other libraries
// The production instance lives in the composition root; this module keeps the
// UI-facing atom names stable
export {
  highScoreIsFormVisibleAtom,
  highScoreIsSubmittingAtom,
  highScoreMachineAtom,
  highScoreMachineSendAtom,
  highScoreNewHighScoreIdAtom,
  top10HighScoresAtom,
} from "@/state/production";
