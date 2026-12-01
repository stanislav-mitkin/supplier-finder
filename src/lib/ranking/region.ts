const norm = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/[^a-zа-я0-9\s-]/g, " ").replace(/\s+/g, " ").trim();

// Federal cities and their surrounding regions are treated as one market.
const REGION_ALIASES: Array<string[]> = [
  ["москва", "московская область", "подмосковье", "мо"],
  ["санкт-петербург", "спб", "питер", "петербург", "ленинградская область", "ло"],
  ["севастополь", "крым"],
];

const NATIONWIDE = /(?:по\s+(?:всей\s+)?(?:россии|рф)|вся\s+россия|все\s+регионы|по\s+всей\s+стране)/;

/** Word stems (≥4 chars) so that "Казань" matches "в Казани". */
function stems(text: string): string[] {
  return norm(text)
    .split(/[\s-]+/)
    .filter((w) => w.length >= 3)
    .map((w) => (w.length > 5 ? w.slice(0, Math.max(4, w.length - 2)) : w));
}

function expandRegion(region: string): string[] {
  const r = norm(region);
  for (const group of REGION_ALIASES) {
    if (group.some((alias) => alias === r || (alias.length > 3 && r.includes(alias)))) return group;
  }
  return [r];
}

function containsTerm(text: string, term: string): boolean {
  const t = norm(text);
  if (term.length <= 3) return new RegExp(`(?:^|\\s)${term}(?:\\s|$)`).test(t);
  const termStems = stems(term);
  return termStems.length > 0 && termStems.every((s) => t.includes(s));
}

/** True when a free-text location/region value refers to the query region. */
export function matchesRegion(value: string, queryRegion: string): boolean {
  return expandRegion(queryRegion).some((term) => containsTerm(value, term));
}

/** True when delivery text covers the whole country. */
export function isNationwide(value: string): boolean {
  return NATIONWIDE.test(norm(value));
}
