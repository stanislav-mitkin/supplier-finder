import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfigError } from "@/lib/env";
import type { ExtractionOutput, SupplierProfile } from "@/lib/profile/types";
import type { SearchProvider } from "@/lib/search/types";
import type { SearchEvent } from "./events";
import { runSearch, type PipelineDeps, type RunRecord } from "./run";

const query = { category: "моцарелла", region: "Казань" };

const emptyExtraction: ExtractionOutput = {
  name: null, supplier_type: null, categories: [], location: null, delivery_regions: [], phones: [], emails: [],
  messengers: [], moq: null, price: null, certificates: [], delivery_terms: null, inn: null,
};

const PAGE_TEXT = "Сыр моцарелла оптом от производителя в Казани. ".repeat(3);

/** Extraction with one verifiable fact, so the profile is not empty. */
const factExtraction: ExtractionOutput = {
  ...emptyExtraction,
  categories: [{ value: "моцарелла", evidence: "Сыр моцарелла оптом", source_url: "" }],
};

const page = (body: string = PAGE_TEXT) =>
  new Response(`<html><body><p>${body}</p></body></html>`, { status: 200, headers: { "content-type": "text/html" } });

function provider(domains: string[]): SearchProvider {
  return {
    name: "stub",
    search: async () => domains.map((d, i) => ({ url: `https://${d}/`, title: d, snippet: "", position: i + 1 })),
  };
}

function deps(overrides: Partial<PipelineDeps> = {}): PipelineDeps & { finished: RunRecord[] } {
  const finished: RunRecord[] = [];
  return {
    getProvider: () => provider(["a.ru", "b.ru"]),
    expand: async () => ["моцарелла оптом Казань", "моцарелла производитель Казань", "сыр для пиццы поставщик Казань"],
    extract: async () => factExtraction,
    runs: { create: async () => "run-1", finish: async (_id, r) => void finished.push(structuredClone(r)) },
    finished,
    ...overrides,
  };
}

async function collect(d: PipelineDeps, signal?: AbortSignal) {
  const events: SearchEvent[] = [];
  const record = await runSearch(query, d, (e) => events.push(e), signal);
  return { events, record };
}

describe("runSearch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("streams stages, suppliers and completes the run record", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => page()));
    const d = deps();
    const { events, record } = await collect(d);

    const types = events.map((e) => (e.type === "stage" ? `stage:${e.stage}` : e.type));
    expect(types).toEqual([
      "run", "stage:expanding", "phrasings", "stage:searching", "candidates",
      "stage:fetching", "stage:extracting", "supplier", "supplier", "stage:done", "done",
    ]);
    expect(record.status).toBe("completed");
    expect(d.finished[0]).toMatchObject({ status: "completed", phrasings: expect.arrayContaining(["моцарелла оптом Казань"]) });
    expect(d.finished[0].candidates.map((c) => c.domain).sort()).toEqual(["a.ru", "b.ru"]);
  });

  it("emits cached suppliers before fetching the rest", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => page()));
    const cachedProfile = { domain: "a.ru", name: "A", status: "ok" } as SupplierProfile;
    const save = vi.fn(async () => {});
    const { events } = await collect(deps({ cache: { get: async () => new Map([["a.ru", cachedProfile]]), save } }));

    const firstSupplier = events.findIndex((e) => e.type === "supplier");
    const fetching = events.findIndex((e) => e.type === "stage" && e.stage === "fetching");
    expect(firstSupplier).toBeLessThan(fetching);
    expect(events[firstSupplier]).toMatchObject({ cached: true, profile: { domain: "a.ru" } });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("fails with a config error instead of returning empty results", async () => {
    const { events, record } = await collect(deps({
      getProvider: () => {
        throw new ConfigError("Missing required environment variable: TAVILY_API_KEY");
      },
    }));
    expect(record.status).toBe("failed");
    expect(events).toContainEqual(expect.objectContaining({ type: "error", code: "config" }));
    expect(events.some((e) => e.type === "supplier")).toBe(false);
  });

  it("reports a provider outage when every phrasing fails", async () => {
    const { events, record } = await collect(deps({
      getProvider: () => ({ name: "down", search: async () => { throw new Error("HTTP 503"); } }),
    }));
    expect(record.status).toBe("failed");
    expect(events).toContainEqual(expect.objectContaining({ type: "error", code: "provider" }));
  });

  it("marks the run partial when the time budget ends after some suppliers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => page()));
    const controller = new AbortController();
    let calls = 0;
    const { events, record } = await collect(
      deps({
        extract: async () => {
          if (++calls === 2) {
            // The deadline hits while the second LLM call is in flight.
            controller.abort();
            throw Object.assign(new Error("aborted"), { name: "AbortError" });
          }
          return factExtraction;
        },
      }),
      controller.signal,
    );
    expect(events.filter((e) => e.type === "supplier")).toHaveLength(1);
    expect(record.status).toBe("partial");
    expect(events).toContainEqual(expect.objectContaining({ type: "warning" }));
  });

  it("keeps running when the run record cannot be stored", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => page()));
    const { events } = await collect(deps({
      runs: { create: async () => { throw new Error("db down"); }, finish: async () => {} },
    }));
    expect(events[0]).toEqual({ type: "run", runId: null });
    expect(events.at(-1)).toMatchObject({ type: "done", status: "completed" });
  });

  it("replaces empty results with reserve candidates", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => page()));
    const domains = Array.from({ length: 12 }, (_, i) => `s${i}.ru`);
    const extracted: string[] = [];
    const { events } = await collect(deps({
      getProvider: () => provider(domains),
      extract: async (prompt) => {
        const domain = /Домен: (\S+)/.exec(prompt)![1];
        extracted.push(domain);
        // The first three primary candidates yield nothing verifiable.
        return ["s0.ru", "s1.ru", "s2.ru"].includes(domain) ? emptyExtraction : factExtraction;
      },
    }));
    const shown = events.filter((e) => e.type === "supplier");
    const unavailable = events.filter((e) => e.type === "unavailable");
    expect(shown).toHaveLength(8);
    expect(unavailable.map((e) => e.type === "unavailable" && e.domain)).toEqual(["s0.ru", "s1.ru", "s2.ru"]);
    expect(extracted.sort()).toEqual([...domains.slice(0, 11)].sort());
  });

  it("does not touch reserves when all primary results are useful", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => page()));
    const extract = vi.fn(async () => factExtraction);
    const domains = Array.from({ length: 12 }, (_, i) => `s${i}.ru`);
    await collect(deps({ getProvider: () => provider(domains), extract }));
    expect(extract).toHaveBeenCalledTimes(8);
  });

  it("skips reserves when the time budget is nearly spent", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => page()));
    let t = 0;
    const extract = vi.fn(async () => emptyExtraction);
    const domains = Array.from({ length: 12 }, (_, i) => `s${i}.ru`);
    const { record } = await collect(deps({
      getProvider: () => provider(domains),
      extract,
      timeBudgetMs: 100_000,
      // Each clock read advances 10s, so less than 90s is left after wave 1.
      now: () => (t += 10_000),
    }));
    expect(extract).toHaveBeenCalledTimes(8);
    expect(record.candidates.filter((c) => c.outcome === "skipped:reserve_no_time")).toHaveLength(4);
  });

  it("emits the assessment after suppliers and survives its failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => page()));
    const ok = await collect(deps({ assess: async (_q, profiles) => Object.fromEntries(profiles.map((p) => [p.domain, { relevance: "high", reasons: [], risks: [] }])) }));
    const types = ok.events.map((e) => e.type);
    expect(types.indexOf("assessment")).toBeGreaterThan(types.lastIndexOf("supplier"));

    const failed = await collect(deps({ assess: async () => { throw new Error("LLM down"); } }));
    expect(failed.record.status).toBe("completed");
    expect(failed.events).toContainEqual(expect.objectContaining({ type: "warning", message: expect.stringContaining("Оценка ИИ недоступна") }));
  });

  it("reports a provider outage when every extraction fails with an error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => page()));
    const { events, record } = await collect(deps({
      extract: async () => {
        throw new Error("429 insufficient_quota");
      },
    }));
    expect(record.status).toBe("failed");
    expect(events).toContainEqual(expect.objectContaining({ type: "error", code: "provider" }));
    expect(events.some((e) => e.type === "supplier")).toBe(false);
  });
});
