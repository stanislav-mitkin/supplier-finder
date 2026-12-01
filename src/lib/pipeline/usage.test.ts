import { describe, expect, it } from "vitest";
import { formatUsage } from "@/components/search/format-usage";
import type { Env } from "@/lib/env";
import { estimateCostRub, pricesFromEnv, UsageMeter } from "./usage";

const fullEnv = {
  LLM_PRICE_FAST_IN_PER_1M_USD: 0.25,
  LLM_PRICE_FAST_OUT_PER_1M_USD: 2,
  LLM_PRICE_EXTRACT_IN_PER_1M_USD: 1.25,
  LLM_PRICE_EXTRACT_OUT_PER_1M_USD: 10,
  SEARCH_PRICE_PER_CALL_USD: 0.008,
  EXTRACT_PRICE_PER_CALL_USD: 0.0016,
  USD_RUB_RATE: 100,
} as Env;

describe("usage and cost", () => {
  it("estimates cost in rubles when all prices are configured", () => {
    const meter = new UsageMeter();
    meter.addLlm("fast", { inputTokens: 1000, outputTokens: 200 });
    meter.addLlm("extract", { inputTokens: 100_000, outputTokens: 10_000 });
    meter.addSearchCall();
    meter.addSearchCall();
    meter.addExtractCall();
    const report = meter.report(pricesFromEnv(fullEnv));
    // fast 0.00025+0.0004, extract 0.125+0.1, search 0.016, extract 0.0016 = 0.24325 USD
    expect(report.costRub).toBe(24.33);
    expect(report.searchCalls).toBe(2);
  });

  it("reports usage without cost when any price is missing", () => {
    expect(pricesFromEnv({ ...fullEnv, USD_RUB_RATE: undefined })).toBeNull();
    const report = new UsageMeter().report(null);
    expect(report.costRub).toBeNull();
    expect(formatUsage(report)).not.toContain("₽");
  });

  it("shows zero extraction tokens for an all-cached run", () => {
    const meter = new UsageMeter();
    meter.addLlm("fast", { inputTokens: 300, outputTokens: 80 });
    const report = meter.report(pricesFromEnv(fullEnv));
    expect(report.llm.extract).toEqual({ inputTokens: 0, outputTokens: 0 });
    expect(estimateCostRub(report, pricesFromEnv(fullEnv)!)).toBeGreaterThan(0);
  });

  it("formats usage for the UI", () => {
    const meter = new UsageMeter();
    meter.addLlm("extract", { inputTokens: 12_000, outputTokens: 345 });
    meter.addSearchCall();
    expect(formatUsage(meter.report(pricesFromEnv(fullEnv)))).toMatch(/12\s345 токенов LLM · поисковых запросов: 1 · ≈ \d+,\d{2} ₽/);
  });
});
