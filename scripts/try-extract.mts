// Dev tool: runs search -> page loading -> LLM extraction -> evidence
// verification for one phrasing and prints fill rate and rejections.
// Usage: npx tsx scripts/try-extract.mts "сыр моцарелла оптом Казань" [maxCandidates]
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { config } from "dotenv";
import { collectCandidates } from "../src/lib/pipeline/collect";
import { loadCandidatePages } from "../src/lib/pipeline/pages";
import { EXTRACTION_SYSTEM, extractProfile } from "../src/lib/profile/extract";
import { extractionSchema, type SupplierProfile } from "../src/lib/profile/types";
import { createTavilyProvider, tavilyExtract } from "../src/lib/search/tavily";

config({ path: ".env.local" });

const phrasing = process.argv[2] ?? "сыр моцарелла оптом Казань";
const maxCandidates = Number(process.argv[3] ?? 4);
const tavilyKey = process.env.TAVILY_API_KEY ?? "";
const model = createOpenAI({ apiKey: process.env.OPENAI_API_KEY })(process.env.LLM_MODEL_EXTRACT ?? "gpt-5.5");

const SINGLE: Array<keyof SupplierProfile> = ["supplierType", "location", "moq", "price", "deliveryTerms", "inn"];
const LISTS: Array<keyof SupplierProfile> = ["categories", "deliveryRegions", "phones", "emails", "certificates"];

const t0 = Date.now();
const { candidates } = await collectCandidates(createTavilyProvider(tavilyKey), [phrasing]);
const loaded = await loadCandidatePages(candidates.slice(0, maxCandidates), {
  fallback: (urls) => tavilyExtract(tavilyKey, urls),
});
console.log("pages loaded in", Date.now() - t0, "ms");

let tokens = 0;
await Promise.all(
  loaded.map(async ({ candidate, pages }) => {
    const started = Date.now();
    const r = await extractProfile(candidate, pages, async (prompt) => {
      const res = await generateText({
        model,
        output: Output.object({ schema: extractionSchema }),
        system: EXTRACTION_SYSTEM,
        prompt,
      });
      tokens += (res.usage.inputTokens ?? 0) + (res.usage.outputTokens ?? 0);
      return res.output;
    });
    const p = r.profile;
    const filled = [
      ...SINGLE.filter((k) => p[k]),
      ...LISTS.filter((k) => (p[k] as unknown[]).length > 0),
    ];
    console.log(`\n${p.domain} [${p.sourceType}] pages=${pages.map((x) => x.via).join(",")} ${Date.now() - started}ms err=${r.error ?? "-"}`);
    console.log("  filled:", filled.join(", "));
    console.log("  rejected:", r.rejected.map((x) => `${x.field}:${x.reason}`).join(", ") || "none");
  }),
);
console.log("\ntotal", Date.now() - t0, "ms, tokens", tokens);
