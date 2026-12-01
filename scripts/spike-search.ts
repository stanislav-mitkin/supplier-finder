/**
 * Search provider spike: runs real B2B food queries through each provider,
 * dedupes candidates, fetches pages and measures cheap data signals
 * (phone, email, MOQ, price, certificates, region mention) without LLM calls.
 *
 * Usage: npx tsx scripts/spike-search.ts [--out docs/spike-search.json]
 */
import { writeFileSync } from "node:fs";
import { config } from "dotenv";
import { dedupeCandidates, prioritizeCandidates, type Candidate } from "../src/lib/pipeline/domains";
import { fetchPage, isFetchFailure } from "../src/lib/pipeline/fetch-page";
import { createSerperProvider } from "../src/lib/search/serper";
import { createTavilyProvider } from "../src/lib/search/tavily";
import type { SearchProvider } from "../src/lib/search/types";

config({ path: ".env.local" });

const QUERIES: Array<{ category: string; region: string }> = [
  { category: "сыр моцарелла", region: "Казань" },
  { category: "мясо говядина полутуши", region: "Новосибирск" },
  { category: "крафт-упаковка для еды", region: "Екатеринбург" },
  { category: "замороженные овощи", region: "Москва" },
  { category: "специи и приправы", region: "Краснодар" },
  { category: "мука пшеничная высший сорт", region: "Ростов-на-Дону" },
  { category: "молоко сухое", region: "Санкт-Петербург" },
  { category: "одноразовая посуда для кафе", region: "Нижний Новгород" },
];

const CANDIDATES_PER_QUERY = 8;

const SIGNALS: Record<string, RegExp> = {
  phone: /(?:\+7|\b8)[\s(-]*\d{3,4}[\s)-]*\d{2,3}[\s-]*\d{2}[\s-]*\d{2}/,
  email: /[\w.+-]+@[\w-]+\.[\w.-]+/,
  moq: /минимальн\w*\s+(?:заказ|парти|объ[её]м)|от\s+\d+\s?(?:кг|т|тонн|шт|упак|короб|ящ)/i,
  price: /\d[\d\s.,]*\s?(?:руб|₽|р\.)/i,
  certificate: /гост|сертификат|деклараци|haccp|хассп|iso\s?\d|халяль|halal|\bту\s?\d/i,
};

interface CandidateResult {
  domain: string;
  sourceType: Candidate["sourceType"];
  fetched: boolean;
  fetchFailure?: string;
  usedProviderContent: boolean;
  signals: Record<string, boolean>;
  regionMentioned: boolean;
}

async function evaluate(provider: SearchProvider) {
  const perQuery = [];
  for (const q of QUERIES) {
    const phrasing = `${q.category} оптом ${q.region}`;
    const started = Date.now();
    let hits;
    try {
      hits = await provider.search(phrasing, { limit: 10 });
    } catch (err) {
      perQuery.push({ ...q, error: String(err), candidates: [] as CandidateResult[], searchMs: 0 });
      continue;
    }
    const searchMs = Date.now() - started;
    const candidates = prioritizeCandidates(dedupeCandidates(hits), CANDIDATES_PER_QUERY);
    const results = await Promise.all(
      candidates.map(async (c): Promise<CandidateResult> => {
        const page = await fetchPage(c.url);
        const fetched = !isFetchFailure(page);
        const text = fetched ? page.text : (c.content ?? "");
        return {
          domain: c.domain,
          sourceType: c.sourceType,
          fetched,
          fetchFailure: isFetchFailure(page) ? `${page.reason}${page.detail ? `:${page.detail}` : ""}` : undefined,
          usedProviderContent: !fetched && Boolean(c.content),
          signals: Object.fromEntries(Object.entries(SIGNALS).map(([k, re]) => [k, re.test(text)])),
          regionMentioned: text.toLowerCase().includes(q.region.toLowerCase().slice(0, 5)),
        };
      }),
    );
    perQuery.push({ ...q, rawHits: hits.length, searchMs, candidates: results });
    console.log(`[${provider.name}] ${phrasing}: ${hits.length} hits -> ${results.length} candidates`);
  }
  return perQuery;
}

function pct(n: number, d: number) {
  return d === 0 ? "—" : `${Math.round((n / d) * 100)}%`;
}

function summarize(name: string, perQuery: Awaited<ReturnType<typeof evaluate>>) {
  const all = perQuery.flatMap((q) => q.candidates);
  const withText = all.filter((c) => c.fetched || c.usedProviderContent);
  const count = (k: string) => withText.filter((c) => c.signals[k]).length;
  return {
    provider: name,
    queries: perQuery.length,
    errors: perQuery.filter((q) => "error" in q && q.error).length,
    candidates: all.length,
    supplierSites: all.filter((c) => c.sourceType === "supplier_site").length,
    aggregators: all.filter((c) => c.sourceType === "aggregator").length,
    fetchOk: pct(all.filter((c) => c.fetched).length, all.length),
    textAvailable: pct(withText.length, all.length),
    phone: pct(count("phone"), withText.length),
    email: pct(count("email"), withText.length),
    moq: pct(count("moq"), withText.length),
    price: pct(count("price"), withText.length),
    certificate: pct(count("certificate"), withText.length),
    region: pct(withText.filter((c) => c.regionMentioned).length, withText.length),
    avgSearchMs: Math.round(perQuery.reduce((s, q) => s + q.searchMs, 0) / perQuery.length),
  };
}

async function main() {
  const outIdx = process.argv.indexOf("--out");
  const out = outIdx > 0 ? process.argv[outIdx + 1] : "docs/spike-search.json";
  const providers: SearchProvider[] = [];
  if (process.env.TAVILY_API_KEY) providers.push(createTavilyProvider(process.env.TAVILY_API_KEY));
  if (process.env.SERPER_API_KEY) providers.push(createSerperProvider(process.env.SERPER_API_KEY));

  const raw: Record<string, unknown> = {};
  const summary = [];
  for (const p of providers) {
    const perQuery = await evaluate(p);
    raw[p.name] = perQuery;
    summary.push(summarize(p.name, perQuery));
  }
  console.table(summary);
  writeFileSync(out, JSON.stringify({ runAt: new Date().toISOString(), summary, raw }, null, 2));
  console.log(`Saved ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
