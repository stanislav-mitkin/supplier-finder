import type { SearchEvent, TraceEntry } from "@/lib/pipeline/events";
import type { UsageReport } from "@/lib/pipeline/usage";
import type { Fact, SupplierProfile } from "@/lib/profile/types";

export const FIELDS = [
  "phones",
  "emails",
  "location",
  "deliveryRegions",
  "categories",
  "supplierType",
  "moq",
  "price",
  "certificates",
  "deliveryTerms",
  "inn",
] as const;
export type Field = (typeof FIELDS)[number];

export const FIELD_LABEL: Record<Field, string> = {
  phones: "Телефон",
  emails: "Email",
  location: "Местоположение",
  deliveryRegions: "Регионы доставки",
  categories: "Ассортимент",
  supplierType: "Тип поставщика",
  moq: "Мин. заказ",
  price: "Цена",
  certificates: "Документы",
  deliveryTerms: "Условия доставки",
  inn: "ИНН",
};

export interface RelevanceCounts {
  high: number;
  medium: number;
  low: number;
  /** Suppliers without an AI assessment in the run. */
  none: number;
}

export interface QueryMetrics {
  category: string;
  region: string;
  status: string;
  cards: number;
  unavailable: number;
  withContacts: number;
  fieldFilled: Record<Field, number>;
  acceptedValues: number;
  /** null when the run trace is not available (seed snapshots). */
  rejectedValues: number | null;
  /** null when the duration was not recorded (seed snapshots). */
  durationMs: number | null;
  tokens: number;
  /** Category relevance graded by the AI assessment (not by a human). */
  relevance: RelevanceCounts;
  /** Where the data came from: live run, production capture or seed snapshot. */
  source: string;
}

function filled(p: SupplierProfile, f: Field): boolean {
  const v = p[f];
  return Array.isArray(v) ? v.length > 0 : v !== null;
}

function countFacts(p: SupplierProfile): number {
  return FIELDS.reduce((n, f) => {
    const v = p[f] as Fact | Fact[] | null;
    return n + (Array.isArray(v) ? v.length : v ? 1 : 0);
  }, 0);
}

export function profilesOf(events: SearchEvent[]): SupplierProfile[] {
  return events.flatMap((e) => (e.type === "supplier" ? [e.profile] : []));
}

/** Per-query metrics from the event stream and the run trace. */
export function queryMetrics(
  query: { category: string; region: string },
  events: SearchEvent[],
  trace: TraceEntry[] | null,
  source = "live",
): QueryMetrics {
  const profiles = profilesOf(events);
  const done = events.find((e) => e.type === "done");
  const usage = events.find((e): e is Extract<SearchEvent, { type: "usage" }> => e.type === "usage")?.usage;
  const rejected =
    trace === null
      ? null
      : trace.filter((t) => t.kind === "rejected").reduce((n, t) => n + ((t.data as { fields?: unknown[] }).fields?.length ?? 0), 0);
  const assessments = events.find((e): e is Extract<SearchEvent, { type: "assessment" }> => e.type === "assessment")?.assessments ?? {};
  const relevance: RelevanceCounts = { high: 0, medium: 0, low: 0, none: 0 };
  for (const p of profiles) relevance[assessments[p.domain]?.relevance ?? "none"]++;
  const fieldFilled = Object.fromEntries(FIELDS.map((f) => [f, profiles.filter((p) => filled(p, f)).length])) as Record<Field, number>;
  return {
    ...query,
    status: done?.type === "done" ? done.status : "completed",
    cards: profiles.length,
    unavailable: events.filter((e) => e.type === "unavailable").length,
    withContacts: profiles.filter((p) => p.phones.length > 0 || p.emails.length > 0).length,
    fieldFilled,
    acceptedValues: profiles.reduce((n, p) => n + countFacts(p), 0),
    rejectedValues: rejected,
    durationMs: done?.type === "done" ? done.durationMs : null,
    tokens: usage ? totalTokens(usage) : 0,
    relevance,
    source,
  };
}

export function totalTokens(u: UsageReport): number {
  return u.llm.fast.inputTokens + u.llm.fast.outputTokens + u.llm.extract.inputTokens + u.llm.extract.outputTokens;
}

export interface Totals {
  queries: number;
  cards: number;
  unavailable: number;
  contactShare: number;
  fieldShare: Record<Field, number>;
  rejectedShare: number | null;
  tracedRuns: number;
  avgDurationSec: number | null;
  avgTokens: number;
  relevance: RelevanceCounts;
}

export function totals(rows: QueryMetrics[]): Totals {
  const cards = rows.reduce((n, r) => n + r.cards, 0);
  const share = (x: number, d: number) => (d === 0 ? 0 : x / d);
  // Rejection share and duration only over runs where they were recorded.
  const traced = rows.filter((r) => r.rejectedValues !== null);
  const accepted = traced.reduce((n, r) => n + r.acceptedValues, 0);
  const rejected = traced.reduce((n, r) => n + (r.rejectedValues ?? 0), 0);
  const timed = rows.filter((r) => r.durationMs !== null);
  return {
    queries: rows.length,
    cards,
    unavailable: rows.reduce((n, r) => n + r.unavailable, 0),
    contactShare: share(rows.reduce((n, r) => n + r.withContacts, 0), cards),
    fieldShare: Object.fromEntries(FIELDS.map((f) => [f, share(rows.reduce((n, r) => n + r.fieldFilled[f], 0), cards)])) as Record<Field, number>,
    rejectedShare: traced.length ? share(rejected, accepted + rejected) : null,
    tracedRuns: traced.length,
    avgDurationSec: timed.length ? share(timed.reduce((n, r) => n + (r.durationMs ?? 0), 0), timed.length) / 1000 : null,
    avgTokens: share(rows.reduce((n, r) => n + r.tokens, 0), rows.length),
    relevance: rows.reduce(
      (acc, r) => ({ high: acc.high + r.relevance.high, medium: acc.medium + r.relevance.medium, low: acc.low + r.relevance.low, none: acc.none + r.relevance.none }),
      { high: 0, medium: 0, low: 0, none: 0 },
    ),
  };
}

export type ContactCheck = "confirmed" | "not_found" | "unreachable";

/** Whether a verified phone/email is still present on its source page text. */
export function contactOnPage(kind: "phone" | "email", value: string, pageText: string | null): ContactCheck {
  if (pageText === null) return "unreachable";
  if (kind === "email") return pageText.toLowerCase().includes(value.toLowerCase()) ? "confirmed" : "not_found";
  const digits = pageText.replace(/\D/g, "");
  return digits.includes(value.replace(/\D/g, "").slice(-10)) ? "confirmed" : "not_found";
}
