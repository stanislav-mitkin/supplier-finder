import { z } from "zod";
import { SearchProviderError, type SearchHit, type SearchOptions, type SearchProvider } from "./types";

const responseSchema = z.object({
  organic: z
    .array(
      z.object({
        link: z.string(),
        title: z.string().nullish(),
        snippet: z.string().nullish(),
        position: z.number().nullish(),
      }),
    )
    .default([]),
});

export function createSerperProvider(apiKey: string): SearchProvider {
  return {
    name: "serper",
    async search(query: string, { limit, abortSignal }: SearchOptions): Promise<SearchHit[]> {
      const res = await fetch("https://google.serper.dev/search", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
        body: JSON.stringify({ q: query, gl: "ru", hl: "ru", num: limit }),
        signal: abortSignal,
      });
      if (!res.ok) throw new SearchProviderError("serper", `HTTP ${res.status}`);
      const data = responseSchema.parse(await res.json());
      return data.organic.slice(0, limit).map((r, i) => ({
        url: r.link,
        title: r.title ?? "",
        snippet: r.snippet ?? "",
        position: r.position ?? i + 1,
      }));
    },
  };
}
