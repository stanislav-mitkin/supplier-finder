import type { Candidate } from "@/lib/pipeline/domains";
import type { PageText } from "@/lib/pipeline/pages";
import type { ExtractionOutput, RejectedField, SupplierProfile } from "./types";
import { buildVerifiedProfile } from "./verify";

export const EXTRACTION_SYSTEM = `Ты извлекаешь факты о B2B-поставщике продуктов питания (сырьё, готовая продукция, упаковка) из текста его веб-страниц.

Правила:
1. Используй только информацию из переданного текста. Ничего не придумывай и не дополняй из общих знаний.
2. Для каждого значения поле evidence — ДОСЛОВНАЯ цитата из текста страницы (5–200 символов), в которой есть это значение. Копируй символ в символ, без перефразирования и сокращений.
3. source_url — URL страницы, из которой взята цитата (из заголовка "=== PAGE <url> ===").
4. Если данных нет — null или пустой массив. Пустое поле лучше выдуманного.
5. location — где находится сама компания (офис, производство). delivery_regions — куда она доставляет или где работает (доставка, отгрузка, филиалы, представительства). Регионы, где бренд «популярен», «известен», «продаётся в магазинах» или куда экспортируется без указания поставок от этой компании, — НЕ delivery_regions. Не смешивай location и delivery_regions.
6. supplier_type: manufacturer — если цитата прямо говорит, что компания сама производит; distributor — если цитата прямо говорит об оптовой продаже, дистрибуции, оптовой базе. Счётчики товаров, каталоги и витрины тип не доказывают — тогда unknown.
7. moq — минимальный объём заказа ("от 50 кг", "от 1 паллеты"). price — цена с единицами ("от 450 ₽/кг"). Если цена "по запросу" — null.
8. certificates — ГОСТ, ТУ, ISO, HACCP/ХАССП, Halal, Честный знак, декларации и сертификаты соответствия.
9. Если страница — агрегатор или каталог, извлекай данные только об одной компании-поставщике, которой посвящена страница. Если страница — список многих компаний, верни только name из заголовка и пустые остальные поля.`;

export function buildExtractionPrompt(candidate: Candidate, pages: PageText[]): string {
  const header = `Домен: ${candidate.domain}\nТип источника: ${candidate.sourceType === "aggregator" ? "агрегатор/каталог" : "сайт компании"}\nЗаголовок в поиске: ${candidate.title}`;
  const body = pages.map((p) => `=== PAGE ${p.url} ===\n${p.text}`).join("\n\n");
  return `${header}\n\n${body}`;
}

export type ExtractionGenerator = (prompt: string) => Promise<ExtractionOutput>;

export interface ExtractionResult {
  profile: SupplierProfile;
  rejected: RejectedField[];
  error?: string;
}

/**
 * Extracts and verifies a profile. Without pages, or when the model call
 * fails, returns a minimal card (name/domain/source) instead of throwing.
 */
export async function extractProfile(
  candidate: Candidate,
  pages: PageText[],
  generate: ExtractionGenerator,
): Promise<ExtractionResult> {
  if (pages.length === 0) return buildVerifiedProfile(candidate, pages, null);
  try {
    const output = await generate(buildExtractionPrompt(candidate, pages));
    return buildVerifiedProfile(candidate, pages, output);
  } catch (err) {
    const result = buildVerifiedProfile(candidate, pages, null);
    return { ...result, error: err instanceof Error ? err.message : String(err) };
  }
}
