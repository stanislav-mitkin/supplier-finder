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
