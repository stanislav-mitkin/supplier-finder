import "server-only";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output, type LanguageModel } from "ai";
import type { z } from "zod";
import { getEnv, requireEnv } from "@/lib/env";

/** Logical model tiers: "fast" for cheap helper calls, "extract" for data extraction. */
export type ModelTier = "fast" | "extract";

export function getModel(tier: ModelTier): LanguageModel {
  const env = getEnv();
  const modelId = tier === "fast" ? env.LLM_MODEL_FAST : env.LLM_MODEL_EXTRACT;
  switch (env.LLM_PROVIDER) {
    case "openai":
      return createOpenAI({ apiKey: requireEnv("OPENAI_API_KEY") })(modelId);
    case "anthropic":
      return createAnthropic({ apiKey: requireEnv("ANTHROPIC_API_KEY") })(modelId);
  }
}

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

/** Runs a structured-output call and returns the zod-validated object plus token usage. */
export async function generateStructured<T extends z.ZodType>(params: {
  tier: ModelTier;
  schema: T;
  system: string;
  prompt: string;
  abortSignal?: AbortSignal;
}): Promise<{ output: z.infer<T>; usage: LlmUsage }> {
  const result = await generateText({
    model: getModel(params.tier),
    output: Output.object({ schema: params.schema }),
    system: params.system,
    prompt: params.prompt,
    abortSignal: params.abortSignal,
    // Extraction and expansion are reading tasks; low reasoning keeps latency
    // within the streaming budget. Ignored by non-OpenAI providers.
    providerOptions: { openai: { reasoningEffort: "low" } },
  });
  return {
    output: result.output as z.infer<T>,
    usage: {
      inputTokens: result.usage.inputTokens ?? 0,
      outputTokens: result.usage.outputTokens ?? 0,
    },
  };
}
