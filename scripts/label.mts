// Manual labeling of extracted facts (no LLM or search calls).
//   npm run label -- sample [size] [seed]   writes docs/labeling/sample.md
//   npm run label -- score                  reads it, writes docs/labeling/result.json
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadCollectedRuns } from "../src/lib/eval/collected";
import { collectFacts, drawSample, renderSample, scoreLabels } from "../src/lib/eval/labeling";

const SAMPLE = "docs/labeling/sample.md";
const RESULT = "docs/labeling/result.json";
const [command = "sample", sizeArg, seedArg] = process.argv.slice(2);

if (command === "sample") {
  if (existsSync(SAMPLE) && !process.argv.includes("--force")) {
    console.error(`${SAMPLE} already exists (it may contain labels). Use --force to regenerate.`);
    process.exit(1);
  }
  const size = Number(sizeArg ?? 20);
  const seed = Number(seedArg ?? 42);
  const facts = collectFacts(loadCollectedRuns());
  const sample = drawSample(facts, size, seed);
  mkdirSync("docs/labeling", { recursive: true });
  writeFileSync(SAMPLE, renderSample(sample, { seed, total: facts.length }));
  console.log(`${sample.length} of ${facts.length} facts → ${SAMPLE}`);
} else if (command === "score") {
  const result = scoreLabels(readFileSync(SAMPLE, "utf8"));
  writeFileSync(RESULT, `${JSON.stringify({ ...result, scoredAt: new Date().toISOString() }, null, 1)}\n`);
  console.log(result);
} else {
  console.error("Usage: npm run label -- sample [size] [seed] | score");
  process.exit(1);
}
