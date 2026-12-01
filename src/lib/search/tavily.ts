import { z } from "zod";
import { SearchProviderError, type SearchHit, type SearchOptions, type SearchProvider } from "./types";

const responseSchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string().nullish(),
      content: z.string().nullish(),
      raw_content: z.string().nullish(),
    }),
  ),
});

const extractSchema = z.object({
  results: z.array(z.object({ url: z.string(), raw_content: z.string().nullish() })).default([]),
  failed_results: z.array(z.object({ url: z.string().nullish() }).passthrough()).default([]),
});

/**
 * Fetches pages through Tavily's infrastructure. Used as a fallback for sites
 * that refuse connections from the deployment region.
 */
export async function tavilyExtract(
  apiKey: string,
  urls: string[],
  abortSignal?: AbortSignal,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (urls.length === 0) return out;
  const res = await fetch("https://api.tavily.com/extract", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ urls: urls.slice(0, 20), extract_depth: "basic", format: "text" }),
    signal: abortSignal,
  });
  if (!res.ok) throw new SearchProviderError("tavily-extract", `HTTP ${res.status}`);
  const data = extractSchema.parse(await res.json());
  for (const r of data.results) {
    if (r.raw_content && r.raw_content.trim().length >= 50) out.set(r.url, r.raw_content);
  }
  return out;
}

export function createTavilyProvider(apiKey: string): SearchProvider {
  return {
    name: "tavily",
    async search(query: string, { limit, abortSignal }: SearchOptions): Promise<SearchHit[]> {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          query,
          max_results: limit,
          search_depth: "basic",
          include_raw_content: "text",
          country: "russia",
        }),
        signal: abortSignal,
      });
      if (!res.ok) throw new SearchProviderError("tavily", `HTTP ${res.status}`);
      const data = responseSchema.parse(await res.json());
      return data.results.map((r, i) => ({
        url: r.url,
        title: r.title ?? "",
        snippet: r.content ?? "",
        content: r.raw_content ?? undefined,
        position: i + 1,
      }));
    },
  };
}
