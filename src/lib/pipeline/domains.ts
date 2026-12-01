import { getDomain } from "tldts";

export type SourceType = "supplier_site" | "aggregator";

// B2B marketplaces, catalogs and classifieds: kept as sources, but labelled.
const AGGREGATOR_DOMAINS = new Set([
  "pulscen.ru",
  "agroserver.ru",
  "tiu.ru",
  "satu.kz",
  "b2b-center.ru",
  "yell.ru",
  "2gis.ru",
  "avito.ru",
  "ozon.ru",
  "wildberries.ru",
  "market.yandex.ru",
  "yandex.ru",
  "flagma.ru",
  "optlist.ru",
  "rusprofile.ru",
  "list-org.com",
  "zoon.ru",
  "spr.ru",
  "orgpage.ru",
  "allbiz.ru",
  "ru.all.biz",
  "fis.ru",
  "promportal.su",
  "tradedu.ru",
  "optom.ru",
  "vk.com",
  "dzen.ru",
  "fabricators.ru",
  "rbc.ru",
  "regtorg.ru",
  "tradedir.ru",
  "supl.biz",
  "alligator.market",
  "milknet.biz",
  "gde.ru",
  "100best.ru",
  "okolo.market",
  "nnov.ru",
]);

// Sources that never describe a concrete supplier (encyclopedias, video, Q&A).
const IGNORED_DOMAINS = new Set([
  "wikipedia.org",
  "youtube.com",
  "rutube.ru",
  "otvet.mail.ru",
  "pikabu.ru",
  "t.me",
  "telegram.org",
  "instagram.com",
]);

/** Registrable domain (eTLD+1) of a URL, or null for invalid URLs. */
export function registrableDomain(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return getDomain(host) ?? host;
  } catch {
    return null;
  }
}

function matches(set: Set<string>, url: string, domain: string): boolean {
  if (set.has(domain)) return true;
  // Multi-label entries such as "market.yandex.ru" match on hostname suffix.
  const host = new URL(url).hostname.toLowerCase();
  for (const entry of set) {
    if (host === entry || host.endsWith(`.${entry}`)) return true;
  }
  return false;
}

export function classifySource(url: string): SourceType | "ignored" | null {
  const domain = registrableDomain(url);
  if (!domain) return null;
  if (matches(IGNORED_DOMAINS, url, domain)) return "ignored";
  if (matches(AGGREGATOR_DOMAINS, url, domain)) return "aggregator";
  return "supplier_site";
}

export interface Candidate {
  domain: string;
  url: string;
  title: string;
  snippet: string;
  content?: string;
  sourceType: SourceType;
  /** Best (lowest) position this domain reached across all phrasings. */
  bestPosition: number;
}

export interface RankedHit {
  url: string;
  title: string;
  snippet: string;
  content?: string;
  position: number;
}

/**
 * Merges hits from all phrasings: one candidate per registrable domain, the
 * best-positioned hit wins. Aggregators dedupe by domain as well.
 */
export function dedupeCandidates(hits: RankedHit[]): Candidate[] {
  const byDomain = new Map<string, Candidate>();
  for (const hit of hits) {
    const sourceType = classifySource(hit.url);
    if (!sourceType || sourceType === "ignored") continue;
    const domain = registrableDomain(hit.url)!;
    const existing = byDomain.get(domain);
    if (!existing || hit.position < existing.bestPosition) {
      byDomain.set(domain, {
        domain,
        url: hit.url,
        title: hit.title,
        snippet: hit.snippet,
        content: hit.content ?? existing?.content,
        sourceType,
        bestPosition: hit.position,
      });
    } else if (!existing.content && hit.content) {
      existing.content = hit.content;
    }
  }
  return [...byDomain.values()];
}

/** Orders by search position; supplier sites win ties over aggregators. */
export function prioritizeCandidates(candidates: Candidate[], limit: number): Candidate[] {
  return [...candidates]
    .sort((a, b) => {
      if (a.bestPosition !== b.bestPosition) return a.bestPosition - b.bestPosition;
      if (a.sourceType !== b.sourceType) return a.sourceType === "supplier_site" ? -1 : 1;
      return a.domain.localeCompare(b.domain);
    })
    .slice(0, limit);
}
