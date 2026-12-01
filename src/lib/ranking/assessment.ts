import { z } from "zod";
import type { SearchQuery } from "@/lib/pipeline/query";
import type { Fact, SupplierProfile } from "@/lib/profile/types";
import type { Relevance } from "./score";

export const assessmentSchema = z.object({
  items: z.array(
    z.object({
      domain: z.string(),
      relevance: z.enum(["high", "medium", "low"]),
      reasons: z.array(z.string()).max(3).describe("Why it is worth contacting, based only on the given facts"),
      risks: z.array(z.string()).max(3).describe("Risks or what must be clarified, including missing data"),
    }),
  ),
});

export interface Assessment {
  relevance: Relevance;
  reasons: string[];
  risks: string[];
}

export const ASSESSMENT_SYSTEM = `Ты помогаешь закупщику food-бизнеса решить, с какими поставщиками связаться в первую очередь.
Тебе дан запрос закупщика и список поставщиков с ПРОВЕРЕННЫМИ фактами (JSON).
Для каждого поставщика верни:
- relevance: high — поставщик явно продаёт искомый товар; medium — смежный ассортимент или неясно; low — товара нет в ассортименте;
- reasons: до 3 коротких причин связаться;
- risks: до 3 рисков или вопросов, которые нужно уточнить.
Строгие правила:
- Используй только факты из JSON. Не придумывай цены, сертификаты, объёмы, сроки.
- Если важных данных нет (цена, минимальный заказ, документы, доставка в регион закупщика) — укажи это в risks как «уточнить …».
- Пиши по-русски для закупщика, каждый пункт — не длиннее 90 символов. Не упоминай JSON, поля и формат входных данных.
- Верни ровно по одному элементу для каждого domain из входных данных.`;

const values = (facts: Fact[]) => facts.map((f) => f.value);

/** Compact, quote-free view of verified facts for the assessment prompt. */
export function assessmentPrompt(query: SearchQuery, profiles: SupplierProfile[]): string {
  const suppliers = profiles.map((p) => ({
    domain: p.domain,
    name: p.name,
    source: p.sourceType,
    type: p.supplierType?.value ?? null,
    categories: values(p.categories),
    location: p.location?.value ?? null,
    delivery_regions: values(p.deliveryRegions),
    has_phone: p.phones.length > 0,
    has_email: p.emails.length > 0,
    moq: p.moq?.value ?? null,
    price: p.price?.value ?? null,
    certificates: values(p.certificates),
    delivery_terms: p.deliveryTerms?.value ?? null,
  }));
  return `Запрос: «${query.category}», регион закупщика: ${query.region}\n\n${JSON.stringify(suppliers, null, 1)}`;
}

/** Keeps only assessments for suppliers that were actually sent. */
export function sanitizeAssessments(
  output: z.infer<typeof assessmentSchema>,
  profiles: SupplierProfile[],
): Record<string, Assessment> {
  const known = new Set(profiles.map((p) => p.domain));
  const result: Record<string, Assessment> = {};
  for (const item of output.items) {
    if (!known.has(item.domain) || result[item.domain]) continue;
    const clip = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean).slice(0, 3).map((x) => x.slice(0, 160));
    result[item.domain] = { relevance: item.relevance, reasons: clip(item.reasons), risks: clip(item.risks) };
  }
  return result;
}
