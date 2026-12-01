import type { Candidate } from "@/lib/pipeline/domains";
import type { PageText } from "@/lib/pipeline/pages";
import type { ExtractionItem, ExtractionOutput, Fact, RejectedField, SupplierProfile, SupplierType } from "./types";
import { normalizeEmail, normalizeInn, normalizePhone } from "./validators";

const MIN_EVIDENCE_CHARS = 4;

/** Case-, whitespace-, quote-, dash- and ё-insensitive form used for matching. */
export function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[«»„“”"'`]/g, '"')
    .replace(/[‐‑‒–—―]/g, "-")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const digits = (s: string) => s.replace(/\D/g, "");

type Kind = "text" | "phone" | "email" | "inn";

interface VerifyContext {
  pages: Array<{ url: string; norm: string }>;
  rejected: RejectedField[];
}

/**
 * Returns a Fact when the quote occurs on one of the fetched pages (the cited
 * page first, then the others; the source URL is corrected accordingly) and
 * the value is consistent with the quote. Otherwise records a rejection.
 */
function verifyItem(field: string, item: ExtractionItem | null, kind: Kind, ctx: VerifyContext): Fact | null {
  if (!item || !item.value.trim()) return null;
  const evidence = item.evidence.trim();
  if (normalizeForMatch(evidence).length < MIN_EVIDENCE_CHARS) {
    ctx.rejected.push({ field, value: item.value, reason: "evidence_too_short" });
    return null;
  }
  const quote = normalizeForMatch(evidence);
  const ordered = [...ctx.pages].sort((a, b) => Number(b.url === item.source_url) - Number(a.url === item.source_url));
  const page = ordered.find((p) => p.norm.includes(quote));
  if (!page) {
    ctx.rejected.push({ field, value: item.value, reason: "evidence_not_found" });
    return null;
  }

  let value = item.value.trim();
  if (kind === "phone") {
    const phone = normalizePhone(value);
    if (!phone) return reject(ctx, field, value, "invalid_format");
    // National significant number (last 10 digits) must appear in the quote.
    if (!digits(evidence).includes(phone.slice(-10))) return reject(ctx, field, value, "value_not_in_evidence");
    value = phone;
  } else if (kind === "email") {
    const email = normalizeEmail(value);
    if (!email) return reject(ctx, field, value, "invalid_format");
    if (!quote.includes(email)) return reject(ctx, field, value, "value_not_in_evidence");
    value = email;
  } else if (kind === "inn") {
    const inn = normalizeInn(value);
    if (!inn) return reject(ctx, field, value, "invalid_format");
    if (!digits(evidence).includes(inn)) return reject(ctx, field, value, "value_not_in_evidence");
    value = inn;
  }
  return { value, evidence, sourceUrl: page.url };
}

function reject(ctx: VerifyContext, field: string, value: string, reason: RejectedField["reason"]): null {
  ctx.rejected.push({ field, value, reason });
  return null;
}

function verifyList(field: string, items: ExtractionItem[], kind: Kind, ctx: VerifyContext): Fact[] {
  const seen = new Set<string>();
  const out: Fact[] = [];
  items.forEach((item, i) => {
    const fact = verifyItem(`${field}[${i}]`, item, kind, ctx);
    const key = fact && normalizeForMatch(fact.value);
    if (fact && key && !seen.has(key)) {
      seen.add(key);
      out.push(fact);
    }
  });
  return out;
}

/** Applies the "no evidence — no data" rule to raw model output. */
export function buildVerifiedProfile(
  candidate: Candidate,
  pages: PageText[],
  output: ExtractionOutput | null,
  now: Date = new Date(),
): { profile: SupplierProfile; rejected: RejectedField[] } {
  const ctx: VerifyContext = { pages: pages.map((p) => ({ url: p.url, norm: normalizeForMatch(p.text) })), rejected: [] };
  const o = output;
  const name = o ? verifyItem("name", o.name, "text", ctx) : null;
  const supplierType = o?.supplier_type ? verifyItem("supplier_type", o.supplier_type, "text", ctx) : null;

  const profile: SupplierProfile = {
    domain: candidate.domain,
    name: name?.value ?? (candidate.title.trim() || candidate.domain),
    website: candidate.sourceType === "supplier_site" ? `https://${candidate.domain}` : candidate.url,
    sourceType: candidate.sourceType,
    supplierType: supplierType as Fact<SupplierType> | null,
    categories: o ? verifyList("categories", o.categories, "text", ctx) : [],
    location: o ? verifyItem("location", o.location, "text", ctx) : null,
    deliveryRegions: o ? verifyList("delivery_regions", o.delivery_regions, "text", ctx) : [],
    phones: o ? verifyList("phones", o.phones, "phone", ctx) : [],
    emails: o ? verifyList("emails", o.emails, "email", ctx) : [],
    messengers: o ? verifyList("messengers", o.messengers, "text", ctx) : [],
    moq: o ? verifyItem("moq", o.moq, "text", ctx) : null,
    price: o ? verifyItem("price", o.price, "text", ctx) : null,
    certificates: o ? verifyList("certificates", o.certificates, "text", ctx) : [],
    deliveryTerms: o ? verifyItem("delivery_terms", o.delivery_terms, "text", ctx) : null,
    inn: o ? verifyItem("inn", o.inn, "inn", ctx) : null,
    sourceUrls: pages.map((p) => p.url),
    extractedAt: now.toISOString(),
    status: pages.length === 0 ? "no_data" : "ok",
  };
  return { profile, rejected: ctx.rejected };
}

/**
 * Empty result: nothing verified besides the name (no contacts, no facts).
 * Such profiles are listed as unprocessable sources instead of cards.
 */
export function isEmptyProfile(p: SupplierProfile): boolean {
  if (p.status === "no_data") return true;
  const singles = [p.supplierType, p.location, p.moq, p.price, p.deliveryTerms, p.inn];
  const lists = [p.categories, p.deliveryRegions, p.phones, p.emails, p.messengers, p.certificates];
  return singles.every((f) => f === null) && lists.every((l) => l.length === 0);
}
