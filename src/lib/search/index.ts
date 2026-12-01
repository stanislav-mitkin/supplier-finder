import "server-only";
import { getEnv, requireEnv } from "@/lib/env";
import { createSerperProvider } from "./serper";
import { createTavilyProvider } from "./tavily";
import { SearchProviderError, type SearchProvider } from "./types";

export type { SearchHit, SearchProvider } from "./types";
export { SearchProviderError } from "./types";

/** Returns the web search provider selected by SEARCH_PROVIDER. */
export function getSearchProvider(): SearchProvider {
  const { SEARCH_PROVIDER } = getEnv();
  switch (SEARCH_PROVIDER) {
    case "tavily":
      return createTavilyProvider(requireEnv("TAVILY_API_KEY"));
    case "serper":
      return createSerperProvider(requireEnv("SERPER_API_KEY"));
    case "yandex":
      throw new SearchProviderError("yandex", "provider is not implemented yet");
  }
}
