import type { Env } from "@/lib/env";
import type { LlmUsage, ModelTier } from "@/lib/llm/model";

export interface UsageReport {
  llm: Record<ModelTier, { inputTokens: number; outputTokens: number }>;
  searchCalls: number;
  extractCalls: number;
  /** Estimated cost in rubles; null when prices are not configured. */
  costRub: number | null;
}

export interface Prices {
  llm: Record<ModelTier, { inPer1M: number; outPer1M: number }>;
  searchPerCall: number;
  extractPerCall: number;
  usdRub: number;
}

/** Accumulates resource usage of one search run. */
export class UsageMeter {
  private readonly llm: UsageReport["llm"] = {
    fast: { inputTokens: 0, outputTokens: 0 },
    extract: { inputTokens: 0, outputTokens: 0 },
  };
  private searchCalls = 0;
  private extractCalls = 0;

  addLlm(tier: ModelTier, usage: LlmUsage): void {
    this.llm[tier].inputTokens += usage.inputTokens;
    this.llm[tier].outputTokens += usage.outputTokens;
  }

  addSearchCall(): void {
    this.searchCalls++;
  }

  addExtractCall(): void {
    this.extractCalls++;
  }

  report(prices: Prices | null): UsageReport {
    const base = {
      llm: structuredClone(this.llm),
      searchCalls: this.searchCalls,
      extractCalls: this.extractCalls,
    };
    return { ...base, costRub: prices ? estimateCostRub(base, prices) : null };
  }
}

export function estimateCostRub(usage: Omit<UsageReport, "costRub">, prices: Prices): number {
  let usd = usage.searchCalls * prices.searchPerCall + usage.extractCalls * prices.extractPerCall;
  for (const tier of ["fast", "extract"] as const) {
    usd += (usage.llm[tier].inputTokens / 1e6) * prices.llm[tier].inPer1M;
    usd += (usage.llm[tier].outputTokens / 1e6) * prices.llm[tier].outPer1M;
  }
  return Math.round(usd * prices.usdRub * 100) / 100;
}

/** All prices must be configured for a cost estimate; otherwise null. */
export function pricesFromEnv(env: Env): Prices | null {
  const v = [
    env.LLM_PRICE_FAST_IN_PER_1M_USD,
    env.LLM_PRICE_FAST_OUT_PER_1M_USD,
    env.LLM_PRICE_EXTRACT_IN_PER_1M_USD,
    env.LLM_PRICE_EXTRACT_OUT_PER_1M_USD,
    env.SEARCH_PRICE_PER_CALL_USD,
    env.EXTRACT_PRICE_PER_CALL_USD,
    env.USD_RUB_RATE,
  ];
  if (v.some((x) => x === undefined)) return null;
  const [fastIn, fastOut, extIn, extOut, search, extract, usdRub] = v as number[];
  return {
    llm: { fast: { inPer1M: fastIn, outPer1M: fastOut }, extract: { inPer1M: extIn, outPer1M: extOut } },
    searchPerCall: search,
    extractPerCall: extract,
    usdRub,
  };
}
