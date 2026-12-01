import { describe, expect, it } from "vitest";
import type { Fact, SupplierProfile } from "@/lib/profile/types";
import { buildMailto, missingFields, rfqPrompt, rfqRequestSchema } from "./rfq";

const fact = (value: string): Fact => ({ value, evidence: value, sourceUrl: "https://x.ru/" });
const profile = (o: Partial<SupplierProfile> = {}): SupplierProfile => ({
  domain: "x.ru", name: "Сырзавод", website: "https://x.ru", sourceType: "supplier_site", supplierType: null, categories: [],
  location: null, deliveryRegions: [], phones: [], emails: [], messengers: [], moq: null, price: null,
  certificates: [], deliveryTerms: null, inn: null, sourceUrls: [], extractedAt: "2026-12-01T00:00:00Z", status: "ok", ...o,
});
const params = { product: "моцарелла", volume: "500 кг", deliveryCity: "Казань", dates: "", comment: "" };

describe("RFQ", () => {
  it("lists missing commercial terms", () => {
    expect(missingFields(profile({ moq: fact("от 50 кг"), deliveryTerms: fact("самовывоз") }))).toEqual([
      "актуальную цену за единицу и условия оплаты",
      "сертификаты, декларации соответствия и другие документы на продукцию",
    ]);
    expect(missingFields(profile({ moq: fact("1"), price: fact("2"), certificates: [fact("ГОСТ")], deliveryTerms: fact("3") }))).toEqual([]);
  });

  it("puts volume, city, known facts and requests into the prompt", () => {
    const prompt = rfqPrompt(profile({ moq: fact("от 50 кг") }), params);
    expect(prompt).toContain("объём: 500 кг");
    expect(prompt).toContain("город доставки: Казань");
    expect(prompt).toContain("минимальный заказ: от 50 кг");
    expect(prompt).toContain("- актуальную цену за единицу");
    expect(prompt).not.toContain("- минимальный объём заказа");
  });

  it("validates request parameters with field messages", () => {
    const r = rfqRequestSchema.safeParse({ profile: profile(), request: { ...params, volume: "" } });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]).toMatchObject({ path: ["request", "volume"], message: "Укажите объём" });
    expect(rfqRequestSchema.safeParse({ profile: { domain: "x" }, request: params }).success).toBe(false);
    const missing = rfqRequestSchema.safeParse({ profile: profile(), request: {} });
    expect(missing.error?.issues.map((i) => i.message)).toEqual(["Укажите товар", "Укажите объём", "Укажите город доставки"]);
  });

  it("builds an encoded mailto link and caps the body", () => {
    const link = buildMailto("sales@x.ru", { subject: "Запрос КП", body: "Добрый день!\n".repeat(400) });
    expect(link.startsWith("mailto:sales%40x.ru?subject=%D0%97")).toBe(true);
    const body = decodeURIComponent(link.split("&body=")[1]);
    expect(body.length).toBeLessThanOrEqual(1801);
    expect(body.endsWith("…")).toBe(true);
  });
});
