import pLimit from "p-limit";
import type { Candidate } from "./domains";
import { fetchPage, isFetchFailure, MAX_TEXT_CHARS, type FetchFailure } from "./fetch-page";

export const MAX_PAGES_PER_SITE = 2;
const FETCH_CONCURRENCY = 4;

export interface PageText {
  url: string;
  text: string;
  via: "direct" | "search_content" | "extract";
}

export interface CandidatePages {
  candidate: Candidate;
  pages: PageText[];
  failures: FetchFailure[];
}

/** Batch fallback fetcher (Tavily Extract in production, a stub in tests). */
export type ExtractFallback = (urls: string[]) => Promise<Map<string, string>>;

/**
 * Loads at most two pages per candidate: the result page and one contacts /
 * about page found on it. Candidates that fail directly use page content from
 * the search provider when present, otherwise one batched fallback call.
 */
export async function loadCandidatePages(
  candidates: Candidate[],
  options: { fallback?: ExtractFallback; abortSignal?: AbortSignal } = {},
): Promise<CandidatePages[]> {
  const limit = pLimit(FETCH_CONCURRENCY);
  const results: CandidatePages[] = candidates.map((candidate) => ({ candidate, pages: [], failures: [] }));

  // Stage 1: direct fetch of the main page, then its contacts page.
  await Promise.all(
    results.map((r) =>
      limit(async () => {
        let main = await fetchPage(r.candidate.url, options.abortSignal);
        // Search results often point to deep catalog URLs that are 404 or
        // JS-rendered; the site's home page usually has the company facts.
        const root = siteRoot(r.candidate.url);
        if (isFetchFailure(main) && (main.reason === "http" || main.reason === "empty") && root !== r.candidate.url) {
          r.failures.push(main);
          main = await fetchPage(root, options.abortSignal);
        }
        if (isFetchFailure(main)) {
          r.failures.push(main);
          return;
        }
        r.pages.push({ url: main.url, text: main.text, via: "direct" });
        const contactUrl = main.contactLinks[0];
        if (!contactUrl || r.pages.length >= MAX_PAGES_PER_SITE) return;
        const contact = await fetchPage(contactUrl, options.abortSignal);
        if (isFetchFailure(contact)) r.failures.push(contact);
        else r.pages.push({ url: contact.url, text: contact.text, via: "direct" });
      }),
    ),
  );

  // Stage 2: page content already returned by the search provider (free).
  for (const r of results) {
    if (r.pages.length === 0 && r.candidate.content && r.candidate.content.trim().length >= 50) {
      r.pages.push({ url: r.candidate.url, text: r.candidate.content.slice(0, MAX_TEXT_CHARS), via: "search_content" });
    }
  }
  // Stage 3: one batched paid fallback call for candidates still without a page.
  const missing = results.filter((r) => r.pages.length === 0);
  if (missing.length > 0 && options.fallback) {
    try {
      const extracted = await options.fallback(missing.map((r) => r.candidate.url));
      for (const r of missing) {
        const text = extracted.get(r.candidate.url) ?? findByLooseUrl(extracted, r.candidate.url);
        if (text) r.pages.push({ url: r.candidate.url, text: text.slice(0, MAX_TEXT_CHARS), via: "extract" });
      }
    } catch (err) {
      for (const r of missing) {
        r.failures.push({ url: r.candidate.url, reason: "network", detail: `fallback: ${String(err)}` });
      }
    }
  }

  return results;
}

function siteRoot(url: string): string {
  try {
    return `${new URL(url).origin}/`;
  } catch {
    return url;
  }
}

/** Providers may echo URLs with a different trailing slash or protocol. */
function findByLooseUrl(map: Map<string, string>, url: string): string | undefined {
  const loose = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "").toLowerCase();
  const target = loose(url);
  for (const [key, value] of map) if (loose(key) === target) return value;
  return undefined;
}
