// services, features, and other libraries
// The production instance lives in the composition root; this module keeps the
// UI-facing atom names stable
export {
  wordChallengeCurrentGuessWordAtom,
  wordChallengeCurrentTurnAtom,
  wordChallengeHasWonAtom,
  wordChallengeIsRejectedAtom,
  wordChallengeKeypadColorsAtom,
  wordChallengeMachineAtom,
  wordChallengeMachineSendAtom,
  wordChallengePotentialScoreAtom,
  wordChallengeStartTimeAtom,
  wordChallengeTheSecretWordAtom,
  wordChallengeWordScoreAtom,
  wordChallengeWordleGridAtom,
  wordChallengeWordleGuessesAtom,
} from "@/state/production";
