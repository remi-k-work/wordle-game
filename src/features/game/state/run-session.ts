// services, features, and other libraries
// The production instance lives in the composition root; this module keeps the
// UI-facing atom names stable
export {
  confirmForfeitRunAtom,
  runResultAtom,
  runSessionBestRunScoreAtom,
  runSessionBestStreakAtom,
  runSessionCreatedAtAtom,
  runSessionMachineAtom,
  runSessionMachineSendAtom,
  runSessionRunIdAtom,
  runSessionRunScoreAtom,
  runSessionStreakAtom,
} from "@/state/production";
