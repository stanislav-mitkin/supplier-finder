// Compares an extraction model against a stored seed snapshot (gpt-5.5) on the
// same query: one live run, profile cache off. Usage:
//   npm run compare-model -- gpt-5.4-mini "крафт-упаковка для еды" "Екатеринбург"
import { readFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local" });
const [model = "gpt-5.4-mini", category = "крафт-упаковка для еды", region = "Екатеринбург"] = process.argv.slice(2);
process.env.LLM_MODEL_EXTRACT = model; // must be set before env is parsed

const { createPipelineDeps } = await import("../src/lib/pipeline/deps");
const { runSearch } = await import("../src/lib/pipeline/run");
const { normalizeQueryKey } = await import("../src/lib/pipeline/query");
const { FIELDS, FIELD_LABEL, queryMetrics } = await import("../src/lib/eval/metrics");
const { SEED } = await import("../data/seed");
type SearchEvent = import("../src/lib/pipeline/events").SearchEvent;

const query = { category, region };
const seed = SEED[normalizeQueryKey(query)];
if (!seed) throw new Error(`no seed snapshot for ${normalizeQueryKey(query)}`);
const seedModel = JSON.parse(readFileSync("docs/eval.json", "utf8")).meta.model as string;

const deps = createPipelineDeps();
deps.cache = undefined;
deps.runs = undefined;
const events: SearchEvent[] = [];
const record = await runSearch(query, deps, (e) => events.push(e), AbortSignal.timeout(240_000));

const live = queryMetrics(query, events, record.trace, model);
const base = queryMetrics(query, seed.events, null, seedModel);
const usage = events.find((e): e is Extract<SearchEvent, { type: "usage" }> => e.type === "usage")?.usage;
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");

console.log(`\n${category} / ${region}`);
console.log(`| Метрика | ${seedModel} (seed) | ${model} |`);
console.log("|---|---|---|");
console.log(`| Карточек | ${base.cards} | ${live.cards} |`);
console.log(`| С контактами | ${pct(base.withContacts, base.cards)} | ${pct(live.withContacts, live.cards)} |`);
console.log(`| Фактов на карточку | ${(base.acceptedValues / Math.max(1, base.cards)).toFixed(1)} | ${(live.acceptedValues / Math.max(1, live.cards)).toFixed(1)} |`);
console.log(`| Релевантность high | ${pct(base.relevance.high, base.cards)} | ${pct(live.relevance.high, live.cards)} |`);
console.log(`| Отклонено проверкой | — | ${live.rejectedValues} из ${live.acceptedValues + (live.rejectedValues ?? 0)} |`);
for (const f of FIELDS) console.log(`| ${FIELD_LABEL[f]} | ${pct(base.fieldFilled[f], base.cards)} | ${pct(live.fieldFilled[f], live.cards)} |`);
console.log(`\nstatus ${record.status}, ${Math.round((live.durationMs ?? 0) / 1000)}s, cost ${usage?.costRub ?? "—"} ₽, extract tokens ${usage?.llm.extract.inputTokens}/${usage?.llm.extract.outputTokens}`);
const overlap = new Set(seed.events.flatMap((e) => (e.type === "supplier" ? [e.profile.domain] : [])));
console.log(`domains shared with seed: ${events.filter((e) => e.type === "supplier" && overlap.has(e.profile.domain)).length}`);
