// services, features, and other libraries
// The production instance lives in the composition root; this module keeps the
// UI-facing atom and type names stable
export { runActionAtom } from "@/state/production";
export type { RunAction } from "@/features/game/state/factories/run-action";
