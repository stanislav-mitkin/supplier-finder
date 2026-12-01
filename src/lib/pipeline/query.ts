import { z } from "zod";

const field = (accusative: string, nominative: string) =>
  z
    .string({ error: `Укажите ${accusative}` })
    .trim()
    .min(2, `${nominative}: минимум 2 символа`)
    .max(100, `${nominative}: максимум 100 символов`);

export const searchQuerySchema = z.object({
  category: field("категорию товара", "Категория товара"),
  region: field("город или регион", "Город или регион"),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;

export type FieldErrors = Partial<Record<keyof SearchQuery, string>>;

export function parseSearchQuery(
  input: unknown,
): { ok: true; query: SearchQuery } | { ok: false; errors: FieldErrors } {
  const result = searchQuerySchema.safeParse(input);
  if (result.success) return { ok: true, query: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as keyof SearchQuery | undefined;
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return { ok: false, errors };
}

/** Stable cache/history key: case-, whitespace- and ё-insensitive. */
export function normalizeQueryKey(query: SearchQuery): string {
  const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
  return `${norm(query.category)}|${norm(query.region)}`;
}
