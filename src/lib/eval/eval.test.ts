import { describe, expect, it } from "vitest";
import type { SearchEvent, TraceEntry } from "@/lib/pipeline/events";
import type { Fact, SupplierProfile } from "@/lib/profile/types";
import { contactOnPage, queryMetrics, totals } from "./metrics";
import { renderReport } from "./report";

const fact = (value: string): Fact => ({ value, evidence: value, sourceUrl: "https://x.ru/" });
const profile = (domain: string, o: Partial<SupplierProfile> = {}): SupplierProfile => ({
  domain, name: domain, website: `https://${domain}`, sourceType: "supplier_site", supplierType: null, categories: [],
  location: null, deliveryRegions: [], phones: [], emails: [], messengers: [], moq: null, price: null,
  certificates: [], deliveryTerms: null, inn: null, sourceUrls: [], extractedAt: "2026-12-01T00:00:00Z", status: "ok", ...o,
});

const events: SearchEvent[] = [
  { type: "supplier", profile: profile("a.ru", { phones: [fact("+78431234567")], moq: fact("от 50 кг"), categories: [fact("сыр")] }), cached: false },
  { type: "supplier", profile: profile("b.ru", { price: fact("от 400 ₽") }), cached: false },
  { type: "unavailable", domain: "c.ru", url: "https://c.ru/", reason: "no_data" },
  { type: "assessment", assessments: { "a.ru": { relevance: "high", reasons: [], risks: [] } } },
  {
    type: "usage",
    usage: { llm: { fast: { inputTokens: 100, outputTokens: 50 }, extract: { inputTokens: 1000, outputTokens: 200 } }, searchCalls: 3, extractCalls: 0, costRub: null },
  },
  { type: "done", status: "completed", suppliers: 2, durationMs: 30_000 },
];
const trace: TraceEntry[] = [{ at: 1, kind: "rejected", data: { domain: "b.ru", fields: [{}, {}] } }];

describe("eval metrics", () => {
  it("computes per-query metrics", () => {
    const m = queryMetrics({ category: "сыр", region: "Казань" }, events, trace);
    expect(m).toMatchObject({ status: "completed", cards: 2, unavailable: 1, withContacts: 1, acceptedValues: 4, rejectedValues: 2, tokens: 1350 });
    expect(m.fieldFilled.moq).toBe(1);
    expect(m.fieldFilled.inn).toBe(0);
  });

  it("aggregates totals", () => {
    const m = queryMetrics({ category: "сыр", region: "Казань" }, events, trace);
    const t = totals([m, m]);
    expect(t.cards).toBe(4);
    expect(t.contactShare).toBe(0.5);
    expect(t.rejectedShare).toBeCloseTo(2 / 6);
    expect(t.avgDurationSec).toBe(30);
  });

  it("counts relevance and treats missing assessments as not assessed", () => {
    const m = queryMetrics({ category: "сыр", region: "Казань" }, events, trace);
    expect(m.relevance).toEqual({ high: 1, medium: 0, low: 0, none: 1 });
    const noAssessment = queryMetrics({ category: "сыр", region: "Казань" }, events.filter((e) => e.type !== "assessment"), trace);
    expect(noAssessment.relevance).toEqual({ high: 0, medium: 0, low: 0, none: 2 });
    expect(totals([m, noAssessment]).relevance).toEqual({ high: 1, medium: 0, low: 0, none: 3 });
  });

  it("leaves rejection share and duration empty without trace", () => {
    const seedEvents = events.filter((e) => e.type !== "done");
    const m = queryMetrics({ category: "сыр", region: "Казань" }, seedEvents, null, "seed");
    expect(m).toMatchObject({ rejectedValues: null, durationMs: null, source: "seed" });
    expect(totals([m])).toMatchObject({ rejectedShare: null, avgDurationSec: null });
  });

  it("re-verifies contacts on page text", () => {
    expect(contactOnPage("phone", "+78431234567", "Тел.: 8 (843) 123-45-67")).toBe("confirmed");
    expect(contactOnPage("phone", "+78431234567", "Тел.: 8 (843) 765-43-21")).toBe("not_found");
    expect(contactOnPage("email", "Sales@X.ru", "пишите sales@x.ru")).toBe("confirmed");
    expect(contactOnPage("email", "a@x.ru", null)).toBe("unreachable");
  });

  it("renders a markdown report with totals and per-query rows", () => {
    const m = queryMetrics({ category: "сыр", region: "Казань" }, events, trace);
    const md = renderReport([m], { confirmed: 1, not_found: 0, unreachable: 0 }, { runAt: "2026-12-01 10:00 UTC", model: "m", searchProvider: "tavily", environment: "test", dataNote: "test" });
    expect(md).toContain("| Карточек с проверенным телефоном или email | 50% |");
    expect(md).toContain("| сыр | Казань | live | 2 | 1 | 1/0/0 | 1 | 2 из 6 | 30 |");
    expect(md).toContain("| 100% / 0% / 0% (не оценено: 1) |");
  });
});
