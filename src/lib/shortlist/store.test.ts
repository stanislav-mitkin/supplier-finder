import { describe, expect, it } from "vitest";
import type { SupplierProfile } from "@/lib/profile/types";
import { addEntry, NOTE_MAX, parseShortlist, readShortlist, removeEntry, SHORTLIST_KEY, updateEntry, writeShortlist } from "./store";

const profile = (domain: string): SupplierProfile => ({
  domain, name: domain, website: `https://${domain}`, sourceType: "supplier_site", supplierType: null, categories: [],
  location: null, deliveryRegions: [], phones: [], emails: [], messengers: [], moq: null, price: null,
  certificates: [], deliveryTerms: null, inn: null, sourceUrls: [], extractedAt: "2026-12-01T00:00:00Z", status: "ok",
});

function memoryStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), map };
}

const query = { category: "моцарелла", region: "Казань" };

describe("shortlist store", () => {
  it("round-trips entries through storage", () => {
    const storage = memoryStorage();
    const entries = addEntry([], profile("a.ru"), query, new Date("2026-12-01T10:00:00Z"));
    writeShortlist(storage, entries);
    expect(readShortlist(storage)).toEqual([
      { profile: profile("a.ru"), query, addedAt: "2026-12-01T10:00:00.000Z", note: "", contacted: false },
    ]);
  });

  it("does not add duplicates and puts new entries first", () => {
    let entries = addEntry([], profile("a.ru"), query);
    entries = addEntry(entries, profile("b.ru"), query);
    entries = addEntry(entries, profile("a.ru"), query);
    expect(entries.map((e) => e.profile.domain)).toEqual(["b.ru", "a.ru"]);
    expect(removeEntry(entries, "b.ru").map((e) => e.profile.domain)).toEqual(["a.ru"]);
  });

  it("drops corrupted data instead of throwing", () => {
    expect(parseShortlist("{not json")).toEqual([]);
    expect(parseShortlist(JSON.stringify({ a: 1 }))).toEqual([]);
    const valid = addEntry([], profile("a.ru"), query)[0];
    expect(parseShortlist(JSON.stringify([valid, { profile: { domain: 1 } }, "junk"]))).toEqual([valid]);
  });

  it("updates note and contacted mark, capping note length", () => {
    const storage = memoryStorage();
    let entries = addEntry([], profile("a.ru"), query);
    entries = updateEntry(entries, "a.ru", { note: "Звонил, ждут реквизиты" });
    entries = updateEntry(entries, "a.ru", { contacted: true });
    writeShortlist(storage, entries);
    expect(readShortlist(storage)[0]).toMatchObject({ note: "Звонил, ждут реквизиты", contacted: true });
    expect(updateEntry(entries, "a.ru", { note: "x".repeat(5000) })[0].note).toHaveLength(NOTE_MAX);
    expect(storage.map.has(SHORTLIST_KEY)).toBe(true);
  });
});
