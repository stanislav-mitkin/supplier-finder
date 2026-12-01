import { z } from "zod";
import type { SearchQuery } from "./query";

export const expansionSchema = z.object({
  phrasings: z.array(z.string().min(3).max(200)).min(3).max(5),
});

export const EXPANSION_SYSTEM = `Ты помогаешь закупщику food-бизнеса найти B2B-поставщиков в России.
Составь от 3 до 5 разных поисковых запросов на русском языке для веб-поиска.
Требования:
- каждый запрос обязательно содержит город или регион пользователя;
- используй синонимы и уточнения категории товара;
- хотя бы один запрос содержит слово "оптом", хотя бы один — "производитель" или "поставщик";
- без кавычек, операторов поиска и пояснений.`;

export function expansionPrompt(query: SearchQuery): string {
  return `Категория товара: ${query.category}\nГород или регион: ${query.region}`;
}

export type ExpansionGenerator = (query: SearchQuery) => Promise<string[]>;

export interface ExpansionResult {
  phrasings: string[];
  usedFallback: boolean;
  error?: string;
}

/** Expands the query via the injected LLM call; falls back to one raw phrasing on failure. */
export async function expandQuery(query: SearchQuery, generate: ExpansionGenerator): Promise<ExpansionResult> {
  try {
    const phrasings = sanitizePhrasings(query, await generate(query));
    if (phrasings.length > 0) return { phrasings, usedFallback: false };
    return { phrasings: [fallbackPhrasing(query)], usedFallback: true, error: "empty expansion" };
  } catch (err) {
    return {
      phrasings: [fallbackPhrasing(query)],
      usedFallback: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function fallbackPhrasing(query: SearchQuery): string {
  return `${query.category} оптом ${query.region}`;
}

/**
 * Keeps model phrasings that mention the region (the spec requires it),
 * dedupes them and guarantees at least one B2B-intent phrasing.
 */
export function sanitizePhrasings(query: SearchQuery, phrasings: string[]): string[] {
  const regionStem = query.region.toLowerCase().replace(/ё/g, "е").slice(0, Math.max(4, query.region.length - 2));
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of phrasings) {
    const p = raw.replace(/["«»]/g, "").replace(/\s+/g, " ").trim();
    const key = p.toLowerCase().replace(/ё/g, "е");
    if (!p || seen.has(key)) continue;
    seen.add(key);
    result.push(key.includes(regionStem) ? p : `${p} ${query.region}`);
  }
  if (!result.some((p) => /оптом|производител|поставщик/i.test(p))) {
    result.unshift(fallbackPhrasing(query));
  }
  return result.slice(0, 5);
}
