// Quality evaluation.
//   npm run eval            live: golden set through the pipeline (paid LLM + search calls)
//   npm run eval -- --offline  free: metrics over already collected data — seed
//                           snapshots (data/seed) and production captures
//                           (data/eval-captures, trace read from search_runs)
// Both modes re-verify contacts by re-fetching source pages and write
// docs/eval.md and docs/eval.json.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { config } from "dotenv";

config({ path: ".env.local" });

const { fetchPage, isFetchFailure } = await import("../src/lib/pipeline/fetch-page");
const { contactOnPage, profilesOf, queryMetrics } = await import("../src/lib/eval/metrics");
const { renderReport } = await import("../src/lib/eval/report");
type SearchEvent = import("../src/lib/pipeline/events").SearchEvent;
type TraceEntry = import("../src/lib/pipeline/events").TraceEntry;
type QueryMetrics = import("../src/lib/eval/metrics").QueryMetrics;
type ContactCheck = import("../src/lib/eval/metrics").ContactCheck;
type Snapshot = import("../src/lib/snapshots/snapshot").Snapshot;

interface Run {
  query: { category: string; region: string };
  events: SearchEvent[];
  trace: TraceEntry[] | null;
  source: string;
}

const offline = process.argv.includes("--offline");

async function liveRuns(): Promise<Run[]> {
  const { createPipelineDeps } = await import("../src/lib/pipeline/deps");
  const { runSearch } = await import("../src/lib/pipeline/run");
  const golden = JSON.parse(readFileSync("data/golden-set.json", "utf8")) as { queries: Run["query"][] };
  const runs: Run[] = [];
  for (const query of golden.queries) {
    const deps = createPipelineDeps();
    deps.cache = undefined;
    deps.runs = undefined;
    const events: SearchEvent[] = [];
    const record = await runSearch(query, deps, (e) => events.push(e), AbortSignal.timeout(240_000));
    runs.push({ query, events, trace: record.trace, source: "живой прогон" });
    console.log(`${query.category} / ${query.region}: done`);
  }
  return runs;
}

async function offlineRuns(): Promise<Run[]> {
  const runs: Run[] = [];
  for (const f of readdirSync("data/seed").filter((n) => n.endsWith(".json")).sort()) {
    const s = JSON.parse(readFileSync(`data/seed/${f}`, "utf8")) as Snapshot;
    runs.push({ query: s.query, events: s.events, trace: null, source: "seed (локально, РФ)" });
  }
  const { getDb } = await import("../src/lib/db/client");
  const { searchRuns } = await import("../src/lib/db/schema");
  const { eq } = await import("drizzle-orm");
  for (const f of readdirSync("data/eval-captures").filter((n) => n.endsWith(".ndjson")).sort()) {
    const events = readFileSync(`data/eval-captures/${f}`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as SearchEvent);
    const runId = events.find((e) => e.type === "run")?.runId ?? null;
    const [row] = runId
      ? await getDb().select({ trace: searchRuns.trace, category: searchRuns.queryCategory, region: searchRuns.queryRegion }).from(searchRuns).where(eq(searchRuns.id, runId))
      : [];
    if (!row) {
      console.log(`skip ${f}: run record not found`);
      continue;
    }
    runs.push({ query: { category: row.category, region: row.region }, events, trace: row.trace as TraceEntry[], source: "production (Vercel fra1)" });
  }
  return runs;
}

const runs = offline ? await offlineRuns() : await liveRuns();

const pageCache = new Map<string, string | null>();
async function pageText(url: string): Promise<string | null> {
  if (!pageCache.has(url)) {
    const page = await fetchPage(url);
    pageCache.set(url, isFetchFailure(page) ? null : page.text);
  }
  return pageCache.get(url)!;
}

const rows: QueryMetrics[] = [];
const contacts: Record<ContactCheck, number> = { confirmed: 0, not_found: 0, unreachable: 0 };
const raw = [];
for (const run of runs) {
  const metrics = queryMetrics(run.query, run.events, run.trace, run.source);
  rows.push(metrics);
  const checks: Array<{ domain: string; kind: string; value: string; result: ContactCheck }> = [];
  for (const p of profilesOf(run.events)) {
    for (const [kind, facts] of [["phone", p.phones], ["email", p.emails]] as const) {
      for (const f of facts) {
        const result = contactOnPage(kind, f.value, await pageText(f.sourceUrl));
        contacts[result]++;
        checks.push({ domain: p.domain, kind, value: f.value, result });
      }
    }
  }
  raw.push({ query: run.query, source: run.source, metrics, contactChecks: checks });
  console.log(`${run.query.category} / ${run.query.region} [${run.source}]: ${metrics.cards} cards, ${metrics.withContacts} with contacts`);
}

const meta = {
  runAt: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
  model: process.env.LLM_MODEL_EXTRACT ?? "gpt-5.5",
  searchProvider: process.env.SEARCH_PROVIDER ?? "tavily",
  environment: offline ? "офлайн-расчёт по собранным данным" : "живой прогон, локально (сеть в РФ)",
  dataNote: offline
    ? `Данные: ${runs.length} уже выполненных поисков — seed-снимки демо-примеров (собраны локально из РФ) и production-прогоны на Vercel; новых вызовов LLM и поиска не было. Это не полный golden set из \`data/golden-set.json\`: полный живой прогон — \`npm run eval\` (платный).`
    : "Данные: golden set `data/golden-set.json`, кэш профилей и сохранённые результаты не использовались.",
};
writeFileSync("docs/eval.md", renderReport(rows, contacts, meta));
writeFileSync("docs/eval.json", `${JSON.stringify({ meta, contacts, rows, raw }, null, 1)}\n`);
console.log("contacts:", contacts, "→ docs/eval.md");
