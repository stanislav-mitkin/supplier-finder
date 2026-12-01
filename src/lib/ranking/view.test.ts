import { describe, expect, it } from "vitest";
import type { Fact, SupplierProfile } from "@/lib/profile/types";
import { rankAndFilter } from "./view";

const fact = (value: string): Fact => ({ value, evidence: value, sourceUrl: "https://x.ru/" });
const profile = (domain: string, o: Partial<SupplierProfile> = {}): SupplierProfile => ({
  domain, name: domain, website: `https://${domain}`, sourceType: "supplier_site", supplierType: null, categories: [],
  location: null, deliveryRegions: [], phones: [], emails: [], messengers: [], moq: null, price: null,
  certificates: [], deliveryTerms: null, inn: null, sourceUrls: [], extractedAt: "2026-12-01T00:00:00Z", status: "ok", ...o,
});

const entries = [
  { profile: profile("weak.ru", { sourceType: "aggregator" }) },
  { profile: profile("strong.ru", { phones: [fact("+78431234567")], location: fact("Казань"), certificates: [fact("ГОСТ")] }) },
  { profile: profile("mid.ru", { emails: [fact("a@mid.ru")], deliveryRegions: [fact("по всей России")], price: fact("от 300 ₽") }) },
];
const base = { region: "Казань", filters: new Set<never>(), assessments: null };

describe("rankAndFilter", () => {
  it("keeps arrival order while streaming and sorts by score when finished", () => {
    expect(rankAndFilter(entries, { ...base, sortByScore: false }).map((r) => r.entry.profile.domain)).toEqual(["weak.ru", "strong.ru", "mid.ru"]);
    expect(rankAndFilter(entries, { ...base, sortByScore: true }).map((r) => r.entry.profile.domain)).toEqual(["strong.ru", "mid.ru", "weak.ru"]);
  });

  it("applies filters with AND semantics", () => {
    const run = (...f: string[]) =>
      rankAndFilter(entries, { ...base, sortByScore: true, filters: new Set(f as never[]) }).map((r) => r.entry.profile.domain);
    expect(run("contacts")).toEqual(["strong.ru", "mid.ru"]);
    expect(run("delivers")).toEqual(["strong.ru", "mid.ru"]);
    expect(run("located")).toEqual(["strong.ru"]);
    expect(run("contacts", "terms")).toEqual(["mid.ru"]);
    expect(run("sitesOnly", "documents")).toEqual(["strong.ru"]);
    expect(run("located", "terms")).toEqual([]);
  });

  it("uses assessment relevance in the score", () => {
    const ranked = rankAndFilter(entries, {
      ...base,
      sortByScore: true,
      assessments: { "mid.ru": { relevance: "high", reasons: [], risks: [] }, "strong.ru": { relevance: "low", reasons: [], risks: [] } },
    });
    expect(ranked.find((r) => r.entry.profile.domain === "mid.ru")!.assessment?.relevance).toBe("high");
    expect(ranked[0].entry.profile.domain).toBe("mid.ru");
  });
});
