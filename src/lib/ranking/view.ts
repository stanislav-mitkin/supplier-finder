import type { SupplierProfile } from "@/lib/profile/types";
import type { Assessment } from "./assessment";
import { deliversToRegion, locatedInRegion, scoreSupplier, type SupplierScore } from "./score";

export type FilterKey = "contacts" | "located" | "delivers" | "documents" | "terms" | "sitesOnly";

export const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: "contacts", label: "Есть контакты" },
  { key: "located", label: "Находится в регионе" },
  { key: "delivers", label: "Доставляет в регион" },
  { key: "documents", label: "Есть документы" },
  { key: "terms", label: "Указаны цена или MOQ" },
  { key: "sitesOnly", label: "Только сайты компаний" },
];

export function matchesFilter(p: SupplierProfile, key: FilterKey, region: string): boolean {
  switch (key) {
    case "contacts":
      return p.phones.length > 0 || p.emails.length > 0;
    case "located":
      return locatedInRegion(p, region);
    case "delivers":
      return deliversToRegion(p, region) || locatedInRegion(p, region);
    case "documents":
      return p.certificates.length > 0;
    case "terms":
      return p.price !== null || p.moq !== null;
    case "sitesOnly":
      return p.sourceType === "supplier_site";
  }
}

export interface RankedEntry<T extends { profile: SupplierProfile }> {
  entry: T;
  score: SupplierScore;
  assessment: Assessment | undefined;
}

/**
 * Scores entries, applies all active filters (AND) and orders by score once
 * the run is finished; during streaming the arrival order is kept.
 */
export function rankAndFilter<T extends { profile: SupplierProfile }>(
  entries: T[],
  options: { region: string; filters: Set<FilterKey>; assessments: Record<string, Assessment> | null; sortByScore: boolean },
): RankedEntry<T>[] {
  const ranked = entries
    .filter((e) => [...options.filters].every((f) => matchesFilter(e.profile, f, options.region)))
    .map((entry) => {
      const assessment = options.assessments?.[entry.profile.domain];
      return { entry, assessment, score: scoreSupplier(entry.profile, options.region, assessment?.relevance) };
    });
  if (options.sortByScore) ranked.sort((a, b) => b.score.total - a.score.total);
  return ranked;
}
