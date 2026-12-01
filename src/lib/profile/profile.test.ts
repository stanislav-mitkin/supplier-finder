import { describe, expect, it } from "vitest";
import type { Candidate } from "@/lib/pipeline/domains";
import type { PageText } from "@/lib/pipeline/pages";
import { isFresh } from "./cache";
import { extractProfile } from "./extract";
import type { ExtractionOutput } from "./types";
import { normalizeEmail, normalizeInn, normalizePhone } from "./validators";
import { buildVerifiedProfile, isEmptyProfile, normalizeForMatch } from "./verify";

const candidate: Candidate = {
  domain: "example-cheese.ru",
  url: "https://example-cheese.ru/",
  title: "Сырзавод Пример",
  snippet: "",
  sourceType: "supplier_site",
  bestPosition: 1,
};

const pages: PageText[] = [
  {
    url: "https://example-cheese.ru/",
    text: "ООО «Сырзавод Пример». Производство в Подольске, доставка по Москве и МО. Минимальный заказ — от 50 кг. Продукция сертифицирована по ГОСТ 32260-2013.",
    via: "direct",
  },
  {
    url: "https://example-cheese.ru/kontakty",
    text: "Отдел продаж: 8 (843) 123-45-67, sales@example-cheese.ru. ИНН 7707083893",
    via: "direct",
  },
];

const empty: ExtractionOutput = {
  name: null, supplier_type: null, categories: [], location: null, delivery_regions: [], phones: [], emails: [],
  messengers: [], moq: null, price: null, certificates: [], delivery_terms: null, inn: null,
};

const it_ = (value: string, evidence: string, source_url = "https://example-cheese.ru/") => ({ value, evidence, source_url });

describe("validators", () => {
  it("normalizes Russian phones to E.164", () => {
    expect(normalizePhone("8 (843) 123-45-67")).toBe("+78431234567");
    expect(normalizePhone("123")).toBeNull();
  });

  it("validates emails", () => {
    expect(normalizeEmail("mailto:Sales@Example.ru")).toBe("sales@example.ru");
    expect(normalizeEmail("sales@")).toBeNull();
  });

  it("checks INN checksums", () => {
    expect(normalizeInn("7707083893")).toBe("7707083893");
    expect(normalizeInn("1234567890")).toBeNull();
    expect(normalizeInn("500100732259")).toBe("500100732259");
  });
});

describe("evidence verification", () => {
  it("keeps verified values and separates location from delivery regions", () => {
    const { profile, rejected } = buildVerifiedProfile(candidate, pages, {
      ...empty,
      name: it_("Сырзавод Пример", "ООО «Сырзавод Пример»"),
      location: it_("Подольск", "Производство в Подольске"),
      delivery_regions: [it_("Москва", "доставка по Москве и МО"), it_("Московская область", "доставка по Москве и МО")],
      moq: it_("от 50 кг", "Минимальный заказ — от 50 кг"),
    });
    expect(rejected).toEqual([]);
    expect(profile.name).toBe("Сырзавод Пример");
    expect(profile.location?.value).toBe("Подольск");
    expect(profile.deliveryRegions.map((f) => f.value)).toEqual(["Москва", "Московская область"]);
    expect(profile.moq).toEqual({ value: "от 50 кг", evidence: "Минимальный заказ — от 50 кг", sourceUrl: "https://example-cheese.ru/" });
    expect(profile.price).toBeNull();
  });

  it("discards a value whose quote is not on the page", () => {
    const { profile, rejected } = buildVerifiedProfile(candidate, pages, {
      ...empty,
      certificates: [it_("HACCP", "Производство сертифицировано по HACCP")],
    });
    expect(profile.certificates).toEqual([]);
    expect(rejected).toEqual([{ field: "certificates[0]", value: "HACCP", reason: "evidence_not_found" }]);
  });

  it("tolerates whitespace, case, quote and dash differences", () => {
    expect(normalizeForMatch("Минимальный  заказ – от 50 КГ")).toBe(normalizeForMatch("минимальный заказ — от 50 кг"));
  });

  it("finds the quote on another page and corrects the source URL", () => {
    const { profile } = buildVerifiedProfile(candidate, pages, {
      ...empty,
      phones: [it_("8 (843) 123-45-67", "Отдел продаж: 8 (843) 123-45-67")],
      emails: [it_("sales@example-cheese.ru", "sales@example-cheese.ru")],
      inn: it_("7707083893", "ИНН 7707083893"),
    });
    expect(profile.phones).toEqual([
      { value: "+78431234567", evidence: "Отдел продаж: 8 (843) 123-45-67", sourceUrl: "https://example-cheese.ru/kontakty" },
    ]);
    expect(profile.emails[0].value).toBe("sales@example-cheese.ru");
    expect(profile.inn?.value).toBe("7707083893");
  });

  it("rejects a phone that is not in its quote and an invalid INN", () => {
    const { profile, rejected } = buildVerifiedProfile(candidate, pages, {
      ...empty,
      phones: [it_("+7 843 999-99-99", "Отдел продаж: 8 (843) 123-45-67")],
      inn: it_("1234567890", "ИНН 7707083893"),
    });
    expect(profile.phones).toEqual([]);
    expect(profile.inn).toBeNull();
    expect(rejected.map((r) => r.reason)).toEqual(["value_not_in_evidence", "invalid_format"]);
  });

  it("dedupes repeated list values", () => {
    const { profile } = buildVerifiedProfile(candidate, pages, {
      ...empty,
      delivery_regions: [it_("Москва", "доставка по Москве"), it_("москва", "доставка по Москве и МО")],
    });
    expect(profile.deliveryRegions).toHaveLength(1);
  });
});

describe("extractProfile", () => {
  it("returns a minimal no_data card when no page is readable", async () => {
    const r = await extractProfile(candidate, [], async () => empty);
    expect(r.profile).toMatchObject({ name: "Сырзавод Пример", domain: "example-cheese.ru", status: "no_data", phones: [] });
  });

  it("returns a minimal card with the error when the model call fails", async () => {
    const r = await extractProfile(candidate, pages, async () => {
      throw new Error("model overloaded");
    });
    expect(r.error).toBe("model overloaded");
    expect(r.profile.status).toBe("ok");
    expect(r.profile.moq).toBeNull();
  });
});

describe("cache freshness", () => {
  it("treats profiles younger than 7 days as fresh", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    expect(isFresh("2026-12-08T00:00:00Z", now)).toBe(true);
    expect(isFresh("2026-12-02T00:00:00Z", now)).toBe(false);
  });
});

describe("isEmptyProfile", () => {
  it("treats a name-only profile as empty and any verified fact as non-empty", () => {
    const nameOnly = buildVerifiedProfile(candidate, pages, { ...empty, name: it_("Сырзавод Пример", "ООО «Сырзавод Пример»") });
    expect(isEmptyProfile(nameOnly.profile)).toBe(true);
    const withMoq = buildVerifiedProfile(candidate, pages, { ...empty, moq: it_("от 50 кг", "Минимальный заказ — от 50 кг") });
    expect(isEmptyProfile(withMoq.profile)).toBe(false);
  });
});
