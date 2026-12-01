export interface SearchHit {
  url: string;
  title: string;
  snippet: string;
  /** Page text when the provider returns it; lets the pipeline skip a fetch. */
  content?: string;
  /** 1-based position in the provider's result list for this query. */
  position: number;
}

export interface SearchOptions {
  limit: number;
  abortSignal?: AbortSignal;
}

export interface SearchProvider {
  readonly name: string;
  search(query: string, options: SearchOptions): Promise<SearchHit[]>;
}

export class SearchProviderError extends Error {
  constructor(
    readonly provider: string,
    message: string,
  ) {
    super(`${provider}: ${message}`);
    this.name = "SearchProviderError";
  }
}
