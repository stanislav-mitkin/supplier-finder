import "server-only";
import { getEnv } from "@/lib/env";
import { generateStructured } from "@/lib/llm/model";
import { getCachedProfiles, saveProfile } from "@/lib/profile/cache";
import { EXTRACTION_SYSTEM } from "@/lib/profile/extract";
import { extractionSchema } from "@/lib/profile/types";
import { getSearchProvider } from "@/lib/search";
import { tavilyExtract } from "@/lib/search/tavily";
import { EXPANSION_SYSTEM, expansionPrompt, expansionSchema } from "./expand";
import type { PipelineDeps } from "./run";
import { createRun, finishRun } from "./runs-store";
import { pricesFromEnv, UsageMeter } from "./usage";
import { ASSESSMENT_SYSTEM, assessmentPrompt, assessmentSchema, sanitizeAssessments } from "@/lib/ranking/assessment";

/** Wires the pipeline to real providers, the database and env configuration. */
export function createPipelineDeps(signal?: AbortSignal): PipelineDeps {
  const env = getEnv();
  const tavilyKey = env.TAVILY_API_KEY;
  const hasDb = Boolean(env.DATABASE_URL);
  const meter = new UsageMeter();
  const prices = pricesFromEnv(env);
  return {
    getProvider: () => {
      const provider = getSearchProvider();
      return {
        name: provider.name,
        search: (q, opts) => {
          meter.addSearchCall();
          return provider.search(q, opts);
        },
      };
    },
    expand: async (query) => {
      const { output, usage } = await generateStructured({
        tier: "fast",
        schema: expansionSchema,
        system: EXPANSION_SYSTEM,
        prompt: expansionPrompt(query),
        abortSignal: signal,
      });
      meter.addLlm("fast", usage);
      return output.phrasings;
    },
    extract: async (prompt) => {
      const { output, usage } = await generateStructured({
        tier: "extract",
        schema: extractionSchema,
        system: EXTRACTION_SYSTEM,
        prompt,
        abortSignal: signal,
      });
      meter.addLlm("extract", usage);
      return output;
    },
    fallback: tavilyKey
      ? (urls) => {
          meter.addExtractCall();
          return tavilyExtract(tavilyKey, urls, signal);
        }
      : undefined,
    assess: async (query, profiles) => {
      const { output, usage } = await generateStructured({
        tier: "fast",
        schema: assessmentSchema,
        system: ASSESSMENT_SYSTEM,
        prompt: assessmentPrompt(query, profiles),
        abortSignal: signal,
      });
      meter.addLlm("fast", usage);
      return sanitizeAssessments(output, profiles);
    },
    usage: { report: () => meter.report(prices) },
    cache: hasDb ? { get: getCachedProfiles, save: saveProfile } : undefined,
    runs: hasDb ? { create: createRun, finish: finishRun } : undefined,
  };
}
