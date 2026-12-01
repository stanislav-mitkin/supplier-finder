import { z } from "zod";
import { supplierProfileSchema } from "@/lib/profile/schema";
import type { SupplierProfile } from "@/lib/profile/types";

export const rfqParamsSchema = z.object({
  product: z.string({ error: "Укажите товар" }).trim().min(2, "Укажите товар").max(200),
  volume: z.string({ error: "Укажите объём" }).trim().min(1, "Укажите объём").max(100),
  deliveryCity: z.string({ error: "Укажите город доставки" }).trim().min(2, "Укажите город доставки").max(100),
  dates: z.string().trim().max(100).optional().default(""),
  comment: z.string().trim().max(1000).optional().default(""),
});

export type RfqParams = z.infer<typeof rfqParamsSchema>;

export const rfqRequestSchema = z.object({ profile: supplierProfileSchema, request: rfqParamsSchema });

export const rfqOutputSchema = z.object({
  subject: z.string().max(200),
  body: z.string().max(4000),
});

export type RfqDraft = z.infer<typeof rfqOutputSchema>;

/** Important commercial terms the profile does not confirm; the letter must ask for them. */
export function missingFields(p: SupplierProfile): string[] {
  const missing: string[] = [];
  if (!p.price) missing.push("актуальную цену за единицу и условия оплаты");
  if (!p.moq) missing.push("минимальный объём заказа");
  if (p.certificates.length === 0) missing.push("сертификаты, декларации соответствия и другие документы на продукцию");
  if (!p.deliveryTerms) missing.push("условия и сроки доставки");
  return missing;
}

export const RFQ_SYSTEM = `Ты пишешь деловое письмо-запрос коммерческого предложения (запрос КП) от закупщика food-бизнеса поставщику.
Правила:
- Русский язык, вежливый деловой стиль, 120–220 слов, без воды.
- Обязательно укажи товар, объём, город доставки и сроки закупщика.
- Каждый пункт из списка «Запросить» оформи как явную просьбу в нумерованном списке.
- Можно сослаться на известные факты о поставщике, но ТОЛЬКО из блока «Известно о поставщике». Ничего не придумывай.
- Не указывай имя и компанию закупщика — в конце оставь подпись-плейсхолдер: «[Ваше имя, компания, телефон]».
- subject — короткая тема письма, до 80 символов.`;

export function rfqPrompt(p: SupplierProfile, params: RfqParams): string {
  const known: string[] = [];
  if (p.supplierType && p.supplierType.value !== "unknown") known.push(`тип: ${p.supplierType.value === "manufacturer" ? "производитель" : "дистрибьютор"}`);
  if (p.categories.length) known.push(`ассортимент: ${p.categories.map((c) => c.value).join(", ")}`);
  if (p.location) known.push(`находится: ${p.location.value}`);
  if (p.deliveryRegions.length) known.push(`доставка: ${p.deliveryRegions.map((r) => r.value).join(", ")}`);
  if (p.moq) known.push(`минимальный заказ: ${p.moq.value}`);
  if (p.price) known.push(`цена: ${p.price.value}`);
  if (p.certificates.length) known.push(`документы: ${p.certificates.map((c) => c.value).join(", ")}`);
  if (p.deliveryTerms) known.push(`условия доставки: ${p.deliveryTerms.value}`);
  const ask = missingFields(p);
  return [
    `Поставщик: ${p.name} (${p.domain})`,
    `Известно о поставщике:\n${known.length ? known.map((k) => `- ${k}`).join("\n") : "- ничего, кроме названия"}`,
    `Потребность закупщика:\n- товар: ${params.product}\n- объём: ${params.volume}\n- город доставки: ${params.deliveryCity}` +
      (params.dates ? `\n- сроки: ${params.dates}` : "") +
      (params.comment ? `\n- комментарий: ${params.comment}` : ""),
    `Запросить:\n${[...ask, "возможность и стоимость пробной партии или образцов"].map((a) => `- ${a}`).join("\n")}`,
  ].join("\n\n");
}

const MAILTO_BODY_LIMIT = 1800;

/** mailto: link; long bodies are cut because some mail clients truncate URLs. */
export function buildMailto(email: string, draft: RfqDraft): string {
  const body = draft.body.length > MAILTO_BODY_LIMIT ? `${draft.body.slice(0, MAILTO_BODY_LIMIT)}…` : draft.body;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(body)}`;
}
