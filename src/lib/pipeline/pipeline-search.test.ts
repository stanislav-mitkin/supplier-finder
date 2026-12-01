import { afterEach, describe, expect, it, vi } from "vitest";
import type { SearchProvider } from "@/lib/search/types";
import { collectCandidates, MAX_CANDIDATES, MAX_RESERVE } from "./collect";
import { classifySource, dedupeCandidates, prioritizeCandidates, registrableDomain, type Candidate } from "./domains";
import { expandQuery, fallbackPhrasing, sanitizePhrasings } from "./expand";
import { htmlToText } from "./fetch-page";
import { loadCandidatePages } from "./pages";
import { normalizeQueryKey, parseSearchQuery } from "./query";

const query = { category: "моцарелла", region: "Казань" };

describe("parseSearchQuery", () => {
  it("accepts a valid query and trims it", () => {
    expect(parseSearchQuery({ category: "  моцарелла ", region: "Казань" })).toEqual({
      ok: true,
      query: { category: "моцарелла", region: "Казань" },
    });
  });

  it("rejects an empty region with a field error", () => {
    const r = parseSearchQuery({ category: "крафт-упаковка", region: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.region).toBeDefined();
      expect(r.errors.category).toBeUndefined();
    }
  });

  it("normalizes the key case-, space- and ё-insensitively", () => {
    expect(normalizeQueryKey({ category: "Сыр  Моцарелла", region: "Орёл" })).toBe("сыр моцарелла|орел");
  });
});

describe("query expansion", () => {
  it("appends the region where the model dropped it and keeps B2B intent", () => {
    const out = sanitizePhrasings(query, ["моцарелла производитель", "сыр для пиццы Казань", "моцарелла производитель"]);
    expect(out).toEqual(["моцарелла производитель Казань", "сыр для пиццы Казань"]);
  });

  it("adds the raw B2B phrasing when no phrasing has B2B intent", () => {
    const out = sanitizePhrasings(query, ["сыр для пиццы Казань", "моцарелла купить Казань"]);
    expect(out[0]).toBe(fallbackPhrasing(query));
  });

  it("falls back to the raw phrasing when the LLM call fails", async () => {
    const r = await expandQuery(query, async () => {
      throw new Error("rate limited");
    });
    expect(r).toEqual({ phrasings: ["моцарелла оптом Казань"], usedFallback: true, error: "rate limited" });
  });
});

describe("domains", () => {
  it("extracts registrable domains", () => {
    expect(registrableDomain("https://shop.example-cheese.ru/contacts")).toBe("example-cheese.ru");
    expect(registrableDomain("not a url")).toBeNull();
  });

  it("classifies aggregators, ignored and supplier sites", () => {
    expect(classifySource("https://kazan.pulscen.ru/products/1")).toBe("aggregator");
    expect(classifySource("https://market.yandex.ru/product/1")).toBe("aggregator");
    expect(classifySource("https://ru.wikipedia.org/wiki/Моцарелла")).toBe("ignored");
    expect(classifySource("https://example-cheese.ru/")).toBe("supplier_site");
  });

  it("merges duplicate domains keeping the best position", () => {
    const merged = dedupeCandidates([
      { url: "https://example-cheese.ru/contacts", title: "b", snippet: "", position: 4 },
      { url: "https://example-cheese.ru/", title: "a", snippet: "", position: 1 },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ domain: "example-cheese.ru", url: "https://example-cheese.ru/", bestPosition: 1 });
  });

  it("caps candidates and prefers supplier sites on equal position", () => {
    const mk = (domain: string, pos: number, sourceType: Candidate["sourceType"]): Candidate => ({
      domain, url: `https://${domain}/`, title: "", snippet: "", sourceType, bestPosition: pos,
    });
    const ranked = prioritizeCandidates(
      [mk("pulscen.ru", 1, "aggregator"), mk("a.ru", 1, "supplier_site"), mk("b.ru", 2, "supplier_site")],
      2,
    );
    expect(ranked.map((c) => c.domain)).toEqual(["a.ru", "pulscen.ru"]);
  });
});

describe("collectCandidates", () => {
  it("reports failing phrasings and caps the candidate list", async () => {
    const provider: SearchProvider = {
      name: "stub",
      async search(q) {
        if (q === "bad") throw new Error("HTTP 500");
        return Array.from({ length: 10 }, (_, i) => ({ url: `https://s${q}${i}.ru/`, title: "", snippet: "", position: i + 1 }));
      },
    };
    const r = await collectCandidates(provider, ["1", "2", "bad"]);
    expect(r.errors).toEqual([{ phrasing: "bad", error: "HTTP 500" }]);
    expect(r.uniqueDomains).toBe(20);
    expect(r.candidates).toHaveLength(MAX_CANDIDATES);
    expect(r.reserve).toHaveLength(MAX_RESERVE);
  });
});

describe("htmlToText", () => {
  it("drops scripts and keeps tel/mailto targets", () => {
    const { text } = htmlToText(
      `<html><body><script>var x=1</script><p>Звоните</p><a href="tel:+78431234567">позвонить</a><a href="mailto:sales@cheese.ru">написать</a></body></html>`,
    );
    expect(text).not.toContain("var x");
    expect(text).toContain("+78431234567");
    expect(text).toContain("sales@cheese.ru");
  });
});

describe("loadCandidatePages", () => {
  afterEach(() => vi.unstubAllGlobals());

  const candidate = (domain: string, content?: string): Candidate => ({
    domain, url: `https://${domain}/`, title: "", snippet: "", content, sourceType: "supplier_site", bestPosition: 1,
  });

  it("uses search content first, then the batched fallback for the rest", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw Object.assign(new Error("timeout"), { name: "TimeoutError" });
    }));
    const fallback = vi.fn(async (urls: string[]) => new Map(urls.map((u) => [u.replace(/\/$/, ""), "x".repeat(80)])));
    const longContent = "Минимальный заказ от 50 кг. ".repeat(5);
    const [withContent, blocked] = await loadCandidatePages([candidate("a.ru", longContent), candidate("b.ru")], { fallback });

    expect(withContent.pages).toEqual([{ url: "https://a.ru/", text: longContent, via: "search_content" }]);
    expect(blocked.pages[0]).toMatchObject({ url: "https://b.ru/", via: "extract" });
    expect(fallback).toHaveBeenCalledWith(["https://b.ru/"]);
    expect(blocked.failures[0].reason).toBe("timeout");
  });

  it("falls back to the site home page when a deep link is 404", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url === "https://d.ru/"
        ? new Response(`<p>${"Производство упаковки для пищевых продуктов. ".repeat(3)}</p>`, { status: 200, headers: { "content-type": "text/html" } })
        : new Response("", { status: 404, headers: { "content-type": "text/html" } }),
    ));
    const [r] = await loadCandidatePages([{ ...candidate("d.ru"), url: "https://d.ru/catalog/item-1" }]);
    expect(r.pages.map((p) => p.url)).toEqual(["https://d.ru/"]);
    expect(r.failures[0]).toMatchObject({ reason: "http", detail: "404" });
  });

  it("prefers the contacts page over the about page", async () => {
    const html: Record<string, string> = {
      "https://e.ru/": `<p>${"Поставки специй оптом. ".repeat(4)}</p><a href="/o-kompanii">О компании</a><a href="/kontakty">Контакты</a>`,
      "https://e.ru/kontakty": `<p>${"Телефон +7 861 123-45-67. ".repeat(3)}</p>`,
      "https://e.ru/o-kompanii": `<p>${"История компании. ".repeat(5)}</p>`,
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      new Response(html[url] ?? "", { status: html[url] ? 200 : 404, headers: { "content-type": "text/html" } }),
    ));
    const [r] = await loadCandidatePages([candidate("e.ru")]);
    expect(r.pages.map((p) => p.url)).toEqual(["https://e.ru/", "https://e.ru/kontakty"]);
  });

  it("fetches the contacts page found on the main page", async () => {
    const html: Record<string, string> = {
      "https://c.ru/": `<p>${"Сыр моцарелла оптом от производителя. ".repeat(3)}</p><a href="/kontakty">Контакты</a>`,
      "https://c.ru/kontakty": `<p>${"Телефон отдела продаж +7 843 123-45-67. ".repeat(3)}</p>`,
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      new Response(html[url] ?? "", { status: html[url] ? 200 : 404, headers: { "content-type": "text/html; charset=utf-8" } }),
    ));
    const [r] = await loadCandidatePages([candidate("c.ru")]);
    expect(r.pages.map((p) => p.url)).toEqual(["https://c.ru/", "https://c.ru/kontakty"]);
  });
});
