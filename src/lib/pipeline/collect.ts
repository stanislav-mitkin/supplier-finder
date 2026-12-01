import type { SearchProvider } from "@/lib/search/types";
import { dedupeCandidates, prioritizeCandidates, type Candidate, type RankedHit } from "./domains";

export const MAX_CANDIDATES = 8;
const RESULTS_PER_PHRASING = 10;

export interface CollectResult {
  candidates: Candidate[];
  totalHits: number;
  uniqueDomains: number;
  errors: Array<{ phrasing: string; error: string }>;
}

/**
 * Runs every phrasing through the search provider in parallel, merges hits by
 * domain and returns the prioritized candidate list. Individual phrasing
 * failures are reported, not thrown; the caller decides if zero hits is fatal.
 */
export async function collectCandidates(
  provider: SearchProvider,
  phrasings: string[],
  abortSignal?: AbortSignal,
): Promise<CollectResult> {
  const errors: CollectResult["errors"] = [];
  const batches = await Promise.all(
    phrasings.map(async (phrasing) => {
      try {
        return await provider.search(phrasing, { limit: RESULTS_PER_PHRASING, abortSignal });
      } catch (err) {
        errors.push({ phrasing, error: err instanceof Error ? err.message : String(err) });
        return [];
      }
    }),
  );
  const hits: RankedHit[] = batches.flat();
  const merged = dedupeCandidates(hits);
  return {
    candidates: prioritizeCandidates(merged, MAX_CANDIDATES),
    totalHits: hits.length,
    uniqueDomains: merged.length,
    errors,
  };
}
