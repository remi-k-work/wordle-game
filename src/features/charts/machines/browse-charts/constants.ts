// types
import type { BrowseCharts } from "./models";

// constants
// A factory rather than a shared constant, the value becomes the machine's live
// context — the same convention as every other machine's INITIAL_*
export const INITIAL_BROWSE_CHARTS = () => ({ sl: "En" }) as const satisfies BrowseCharts;
