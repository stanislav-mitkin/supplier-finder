import { describe, expect, it } from "vitest";
import type { Fact, SupplierProfile } from "@/lib/profile/types";
import { assessmentPrompt, sanitizeAssessments } from "./assessment";
import { isNationwide, matchesRegion } from "./region";
import { scoreSupplier } from "./score";

const fact = (value: string): Fact => ({ value, evidence: value, sourceUrl: "https://x.ru/" });

function profile(overrides: Partial<SupplierProfile> = {}): SupplierProfile {
  return {
    domain: "x.ru", name: "X", website: "https://x.ru", sourceType: "supplier_site", supplierType: null,
    categories: [], location: null, deliveryRegions: [], phones: [], emails: [], messengers: [], moq: null,
    price: null, certificates: [], deliveryTerms: null, inn: null, sourceUrls: [], extractedAt: "2026-12-01T00:00:00Z",
    status: "ok", ...overrides,
  };
}

describe("region matching", () => {
  it("matches inflected city names", () => {
    expect(matchesRegion("г. Казани, ул. Петербургская", "Казань")).toBe(true);
    expect(matchesRegion("Ростове-на-Дону", "Ростов-на-Дону")).toBe(true);
    expect(matchesRegion("Нижнем Новгороде", "Нижний Новгород")).toBe(true);
    expect(matchesRegion("Самара", "Казань")).toBe(false);
  });

  it("treats federal cities and their oblasts as one market", () => {
    expect(matchesRegion("Московская область", "Москва")).toBe(true);
    expect(matchesRegion("Москва и МО", "Москва")).toBe(true);
    expect(matchesRegion("Ленинградская область", "Санкт-Петербург")).toBe(true);
  });

  it("recognizes nationwide delivery", () => {
    expect(isNationwide("Доставка по всей России")).toBe(true);
    expect(isNationwide("по РФ транспортными компаниями")).toBe(true);
    expect(isNationwide("Казань")).toBe(false);
  });
});

describe("scoreSupplier", () => {
  const a = profile({
    phones: [fact("+78431234567")],
    location: fact("Казань"),
    moq: fact("от 50 кг"),
    certificates: [fact("ГОСТ")],
    supplierType: { ...fact("manufacturer"), value: "manufacturer" },
  });
  const b = profile({ sourceType: "aggregator" });

  it("ranks a contactable local manufacturer above an aggregator without contacts", () => {
    expect(scoreSupplier(a, "Казань").total).toBeGreaterThan(scoreSupplier(b, "Казань").total);
  });

  it("computes each component", () => {
    const s = scoreSupplier(a, "Казань", "high");
    const pts = Object.fromEntries(s.components.map((c) => [c.key, c.points]));
    expect(pts).toEqual({ contacts: 20, region: 20, completeness: 11, type: 10, relevance: 20 });
    expect(s.total).toBe(81);
  });

  it("gives partial region points for delivery to the region", () => {
    const remote = profile({ location: fact("Подольск"), deliveryRegions: [fact("Казань и Татарстан")] });
    const region = (p: SupplierProfile) => scoreSupplier(p, "Казань").components.find((c) => c.key === "region")!.points;
    expect(region(remote)).toBe(12);
    expect(region(remote)).toBeLessThan(region(a));
    expect(region(profile({ deliveryRegions: [fact("по всей России")] }))).toBe(12);
  });

  it("marks relevance as pending before the assessment", () => {
    const rel = scoreSupplier(a, "Казань").components.find((c) => c.key === "relevance")!;
    expect(rel).toMatchObject({ points: 0, pending: true });
  });

  it("demotes low relevance", () => {
    expect(scoreSupplier(a, "Казань", "low").total).toBeLessThan(scoreSupplier(a, "Казань", "high").total);
  });
});

describe("assessment", () => {
  const p1 = profile({ domain: "a.ru", price: fact("от 450 ₽/кг") });
  const p2 = profile({ domain: "b.ru" });

  it("sends only verified values without quotes", () => {
    const prompt = assessmentPrompt({ category: "моцарелла", region: "Казань" }, [p1]);
    expect(prompt).toContain("от 450 ₽/кг");
    expect(prompt).not.toContain("evidence");
  });

  it("drops unknown domains and duplicates and clips lists", () => {
    const out = sanitizeAssessments(
      {
        items: [
          { domain: "a.ru", relevance: "high", reasons: ["есть цена", " ", "производитель", "лишний"], risks: [] },
          { domain: "a.ru", relevance: "low", reasons: [], risks: [] },
          { domain: "ghost.ru", relevance: "high", reasons: ["выдуман"], risks: [] },
          { domain: "b.ru", relevance: "medium", reasons: [], risks: ["уточнить цену"] },
        ],
      },
      [p1, p2],
    );
    expect(Object.keys(out)).toEqual(["a.ru", "b.ru"]);
    expect(out["a.ru"]).toEqual({ relevance: "high", reasons: ["есть цена", "производитель", "лишний"], risks: [] });
  });
});
