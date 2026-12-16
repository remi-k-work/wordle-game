// services, features, and other libraries
// The production instance lives in the composition root; this module keeps the
// UI-facing atom names stable
export {
  wordMetaIsAwaitingAtom,
  wordMetaIsLoadingAtom,
  wordMetaMachineAtom,
  wordMetaMachineSendAtom,
  wordMetaTheRiddleAtom,
  wordMetaTheRiddleAudioAtom,
  wordMetaWordDefinitionAtom,
  wordMetaWordDefinitionAudioAtom,
} from "@/state/production";
