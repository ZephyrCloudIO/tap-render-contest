/**
 * Bean starting-recipe helper.
 *
 * The grind engine owns all numbers. When a bean is added we build a starting
 * point from the roast level the user selected; the taste loop closes the gap
 * from there. (Live LLM bean research is intentionally not wired up in this
 * build.)
 */

import type { BeanResearchResult, RoastLevel } from "./types";

export type ResearchSource = "fallback";

export interface ResearchOutcome {
  result: BeanResearchResult;
  source: ResearchSource;
}

/**
 * Build a roast-level starting point for a freshly added bean.
 */
export function createFallbackResearch(roast: RoastLevel): ResearchOutcome {
  return {
    source: "fallback",
    result: {
      roast,
      origin: "Unknown",
      process: "washed",
      tastingNotes: [],
      sourceCitations: [],
      description:
        "Your starting recipe uses the roast level you selected. The taste loop will dial it in from here.",
    },
  };
}
