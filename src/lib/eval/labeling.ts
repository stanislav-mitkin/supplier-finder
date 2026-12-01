import type { SearchEvent } from "@/lib/pipeline/events";
import type { Fact, SupplierProfile } from "@/lib/profile/types";

export interface SampleFact {
  domain: string;
  field: string;
  value: string;
  evidence: string;
  sourceUrl: string;
}

const LABELED_FIELDS: Array<[keyof SupplierProfile, string]> = [
  ["phones", "Телефон"],
  ["emails", "Email"],
  ["messengers", "Мессенджер"],
  ["inn", "ИНН"],
  ["moq", "Мин. заказ"],
  ["price", "Цена"],
  ["deliveryTerms", "Условия доставки"],
  ["location", "Местоположение"],
  ["deliveryRegions", "Регион доставки"],
  ["categories", "Ассортимент"],
  ["supplierType", "Тип поставщика"],
  ["certificates", "Документы"],
];

export const FIELD_GROUPS: Record<string, string[]> = {
  Контакты: ["Телефон", "Email", "Мессенджер", "ИНН"],
  "Коммерческие условия": ["Мин. заказ", "Цена", "Условия доставки"],
  География: ["Местоположение", "Регион доставки"],
  Прочее: ["Ассортимент", "Тип поставщика", "Документы"],
};

/** All verified facts of shown suppliers, one per value; profiles deduped by domain. */
export function collectFacts(runs: Array<{ events: SearchEvent[] }>): SampleFact[] {
  const seen = new Set<string>();
  const facts: SampleFact[] = [];
  for (const run of runs) {
    for (const e of run.events) {
      if (e.type !== "supplier" || seen.has(e.profile.domain)) continue;
      seen.add(e.profile.domain);
      for (const [key, label] of LABELED_FIELDS) {
        const v = e.profile[key] as Fact | Fact[] | null;
        for (const f of Array.isArray(v) ? v : v ? [v] : []) {
          facts.push({ domain: e.profile.domain, field: label, value: f.value, evidence: f.evidence, sourceUrl: f.sourceUrl });
        }
      }
    }
  }
  return facts;
}

/** mulberry32: tiny deterministic PRNG so the sample is reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic shuffle, then at most `perField` facts of each field until `size`. */
export function drawSample(facts: SampleFact[], size: number, seed = 42, perField = 4): SampleFact[] {
  const rnd = mulberry32(seed);
  const shuffled = [...facts];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const perFieldCount = new Map<string, number>();
  const out: SampleFact[] = [];
  for (const f of shuffled) {
    if (out.length >= size) break;
    const n = perFieldCount.get(f.field) ?? 0;
    if (n >= perField) continue;
    perFieldCount.set(f.field, n + 1);
    out.push(f);
  }
  return out;
}

const cell = (s: string) => s.replace(/\|/g, "/").replace(/\s+/g, " ").trim();

export function renderSample(sample: SampleFact[], meta: { seed: number; total: number }): string {
  return [
    "# Ручная разметка извлечённых фактов",
    "",
    `Случайная выборка ${sample.length} из ${meta.total} фактов (seed ${meta.seed}), не больше 4 фактов одного поля.`,
    "",
    "**Как размечать.** В колонке «Оценка» поставьте `+`, если значение верно извлечено из цитаты и относится именно к этому полю",
    "(например, «от 50 кг» — это действительно минимальный заказ, а не фасовка; город — местоположение компании, а не доставка).",
    "Поставьте `−`, если значение искажено, относится к другому полю или к другой компании. Пустая клетка — не размечено.",
    "Что цитата есть на странице, уже проверено кодом; открывать источник нужно только при сомнениях.",
    "",
    "После разметки: `npm run label -- score`, затем `npm run eval -- --offline`.",
    "",
    "| # | Поле | Значение | Цитата | Источник | Оценка |",
    "|---|---|---|---|---|---|",
    ...sample.map((f, i) => `| ${i + 1} | ${f.field} | ${cell(f.value)} | ${cell(f.evidence)} | [${f.domain}](${f.sourceUrl}) |  |`),
    "",
  ].join("\n");
}

export interface LabelResult {
  labeled: number;
  correct: number;
  unlabeled: number;
  precision: number | null;
  byGroup: Record<string, { labeled: number; correct: number }>;
  /** Facts marked incorrect, with the labeler's comment. */
  errors: Array<{ n: number; field: string; value: string; comment: string }>;
}

/**
 * Reads marks from the sample table. A mark starts with `+` (correct) or
 * `−`/`-` (incorrect) and may be followed by a comment; anything else,
 * including mixed marks like "+ и -", counts as unlabeled.
 */
export function scoreLabels(markdown: string): LabelResult {
  const byGroup: LabelResult["byGroup"] = Object.fromEntries(Object.keys(FIELD_GROUPS).map((g) => [g, { labeled: 0, correct: 0 }]));
  const errors: LabelResult["errors"] = [];
  let labeled = 0;
  let correct = 0;
  let unlabeled = 0;
  for (const line of markdown.split("\n")) {
    const cells = line.split("|").map((c) => c.trim());
    // | # | field | value | quote | source | mark |  → ["", "#", field, value, quote, source, mark, ""]
    if (cells.length < 8 || !/^\d+$/.test(cells[1])) continue;
    const [, n, field, value, , , mark] = cells;
    const head = /^([+−-])(?:\s+(.*))?$/.exec(mark);
    const mixed = /^[+−-]\s*и\s*[+−-]/i.test(mark);
    if (!head || mixed) {
      unlabeled++;
      continue;
    }
    const ok = head[1] === "+";
    labeled++;
    if (ok) correct++;
    else errors.push({ n: Number(n), field, value, comment: head[2] ?? "" });
    const group = Object.entries(FIELD_GROUPS).find(([, fields]) => fields.includes(field))?.[0];
    if (group) {
      byGroup[group].labeled++;
      if (ok) byGroup[group].correct++;
    }
  }
  return { labeled, correct, unlabeled, precision: labeled ? correct / labeled : null, byGroup, errors };
}
