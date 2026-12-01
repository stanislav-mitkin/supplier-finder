import type { SupplierProfile } from "@/lib/profile/types";
import { isNationwide, matchesRegion } from "./region";

export type Relevance = "high" | "medium" | "low";

export interface ScoreComponent {
  key: "contacts" | "region" | "completeness" | "type" | "relevance";
  label: string;
  points: number;
  max: number;
  reason: string;
  /** Relevance is pending until the LLM assessment arrives. */
  pending?: boolean;
}

export interface SupplierScore {
  total: number;
  max: number;
  components: ScoreComponent[];
}

const RELEVANCE_POINTS: Record<Relevance, number> = { high: 20, medium: 10, low: 0 };
const RELEVANCE_LABEL: Record<Relevance, string> = { high: "высокая", medium: "средняя", low: "низкая" };

export function locatedInRegion(p: SupplierProfile, region: string): boolean {
  return p.location !== null && matchesRegion(p.location.value, region);
}

export function deliversToRegion(p: SupplierProfile, region: string): boolean {
  return p.deliveryRegions.some((r) => matchesRegion(r.value, region) || isNationwide(r.value));
}

/** Deterministic score from verified facts; relevance comes from the LLM assessment. */
export function scoreSupplier(p: SupplierProfile, region: string, relevance?: Relevance): SupplierScore {
  const phone = p.phones.length > 0;
  const email = p.emails.length > 0;
  const contacts: ScoreComponent = {
    key: "contacts",
    label: "Контакты",
    points: (phone ? 20 : 0) + (email ? 10 : 0),
    max: 30,
    reason: [phone ? "есть телефон" : "нет телефона", email ? "есть email" : "нет email"].join(", "),
  };

  const located = locatedInRegion(p, region);
  const delivers = deliversToRegion(p, region);
  const regionComp: ScoreComponent = {
    key: "region",
    label: "Регион",
    points: located ? 20 : delivers ? 12 : 0,
    max: 20,
    reason: located ? `находится в регионе «${region}»` : delivers ? `доставляет в «${region}»` : "связь с регионом не подтверждена",
  };

  const completenessParts: Array<[boolean, number, string]> = [
    [p.moq !== null, 6, "мин. заказ"],
    [p.price !== null, 6, "цена"],
    [p.certificates.length > 0, 5, "документы"],
    [p.deliveryTerms !== null, 3, "условия доставки"],
  ];
  const present = completenessParts.filter(([has]) => has);
  const completeness = present.reduce((sum, [, pts]) => sum + pts, 0);
  const completenessComp: ScoreComponent = {
    key: "completeness",
    label: "Полнота данных",
    points: completeness,
    max: 20,
    reason: present.length ? `указаны: ${present.map(([, , label]) => label).join(", ")}` : "условия работы не указаны",
  };

  const typePoints = (p.supplierType?.value === "manufacturer" ? 6 : p.supplierType?.value === "distributor" ? 3 : 0) +
    (p.sourceType === "supplier_site" ? 4 : 0);
  const typeComp: ScoreComponent = {
    key: "type",
    label: "Тип поставщика",
    points: typePoints,
    max: 10,
    reason: [
      p.supplierType?.value === "manufacturer" ? "производитель" : p.supplierType?.value === "distributor" ? "дистрибьютор" : "тип не указан",
      p.sourceType === "supplier_site" ? "сайт компании" : "данные с агрегатора",
    ].join(", "),
  };

  const relevanceComp: ScoreComponent = relevance
    ? { key: "relevance", label: "Релевантность", points: RELEVANCE_POINTS[relevance], max: 20, reason: `оценка ИИ: ${RELEVANCE_LABEL[relevance]}` }
    : { key: "relevance", label: "Релевантность", points: 0, max: 20, reason: "оценка ожидается", pending: true };

  const components = [contacts, regionComp, completenessComp, typeComp, relevanceComp];
  return { total: components.reduce((s, c) => s + c.points, 0), max: 100, components };
}
