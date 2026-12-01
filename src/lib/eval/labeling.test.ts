import { describe, expect, it } from "vitest";
import type { SearchEvent } from "@/lib/pipeline/events";
import type { Fact, SupplierProfile } from "@/lib/profile/types";
import { collectFacts, drawSample, renderSample, scoreLabels, type SampleFact } from "./labeling";

const fact = (value: string): Fact => ({ value, evidence: `цитата ${value}`, sourceUrl: "https://x.ru/" });
const profile = (domain: string, o: Partial<SupplierProfile> = {}): SupplierProfile => ({
  domain, name: domain, website: `https://${domain}`, sourceType: "supplier_site", supplierType: null, categories: [],
  location: null, deliveryRegions: [], phones: [], emails: [], messengers: [], moq: null, price: null,
  certificates: [], deliveryTerms: null, inn: null, sourceUrls: [], extractedAt: "2026-12-01T00:00:00Z", status: "ok", ...o,
});

const many: SampleFact[] = Array.from({ length: 30 }, (_, i) => ({
  domain: `d${i}.ru`, field: i < 20 ? "Телефон" : "Цена", value: `v${i}`, evidence: `e${i}`, sourceUrl: "https://x.ru/",
}));

describe("labeling", () => {
  it("collects facts once per supplier domain", () => {
    const events: SearchEvent[] = [
      { type: "supplier", profile: profile("a.ru", { phones: [fact("+7 1")], moq: fact("от 50 кг") }), cached: false },
    ];
    const facts = collectFacts([{ events }, { events }]);
    expect(facts.map((f) => f.field)).toEqual(["Телефон", "Мин. заказ"]);
  });

  it("draws a reproducible, field-stratified sample", () => {
    const a = drawSample(many, 8, 42);
    expect(drawSample(many, 8, 42)).toEqual(a);
    expect(drawSample(many, 8, 7)).not.toEqual(a);
    expect(a.filter((f) => f.field === "Телефон").length).toBeLessThanOrEqual(4);
    expect(a).toHaveLength(8);
  });

  it("computes precision 18 of 19 with one unlabeled row", () => {
    const sample = drawSample(many, 20, 1, 20);
    const md = renderSample(sample, { seed: 1, total: 30 })
      .split("\n")
      .map((line) => {
        const m = /^\| (\d+) \|/.exec(line);
        if (!m) return line;
        const n = Number(m[1]);
        const mark = n <= 18 ? "+" : n === 19 ? "−" : "";
        return line.replace(/\|\s+\|$/, `| ${mark} |`);
      })
      .join("\n");
    const r = scoreLabels(md);
    expect(r).toMatchObject({ labeled: 19, correct: 18, unlabeled: 1 });
    expect(r.precision).toBeCloseTo(18 / 19);
  });

  it("escapes table separators in values and quotes", () => {
    const md = renderSample([{ domain: "a.ru", field: "Цена", value: "100 | 200", evidence: "a\nb", sourceUrl: "https://a.ru/" }], { seed: 1, total: 1 });
    expect(md).toContain("| 1 | Цена | 100 / 200 | a b | [a.ru](https://a.ru/) |  |");
  });

  it("accepts marks with comments and skips mixed marks", () => {
    const row = (n: number, mark: string) => `| ${n} | Цена | v | q | [a.ru](https://a.ru/) | ${mark} |`;
    const r = scoreLabels([row(1, "+ но с оговоркой"), row(2, "- не нашёл на странице"), row(3, "− неверное поле"), row(4, "+ и - спорно"), row(5, "")].join("\n"));
    expect(r).toMatchObject({ labeled: 3, correct: 1, unlabeled: 2 });
    expect(r.errors).toEqual([
      { n: 2, field: "Цена", value: "v", comment: "не нашёл на странице" },
      { n: 3, field: "Цена", value: "v", comment: "неверное поле" },
    ]);
  });
});
