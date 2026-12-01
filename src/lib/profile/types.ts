import { z } from "zod";
import type { SourceType } from "@/lib/pipeline/domains";

/** A verified value: the quote occurs verbatim on the page at `sourceUrl`. */
export interface Fact<T extends string = string> {
  value: T;
  evidence: string;
  sourceUrl: string;
}

export type SupplierType = "manufacturer" | "distributor" | "unknown";

export interface SupplierProfile {
  domain: string;
  name: string;
  website: string;
  sourceType: SourceType;
  supplierType: Fact<SupplierType> | null;
  categories: Fact[];
  /** Where the company itself is located. */
  location: Fact | null;
  /** Where the company delivers / operates; distinct from location. */
  deliveryRegions: Fact[];
  phones: Fact[];
  emails: Fact[];
  messengers: Fact[];
  moq: Fact | null;
  price: Fact | null;
  certificates: Fact[];
  deliveryTerms: Fact | null;
  inn: Fact | null;
  sourceUrls: string[];
  extractedAt: string;
  /** "no_data" when no page yielded readable text. */
  status: "ok" | "no_data";
}

export interface RejectedField {
  field: string;
  value: string;
  reason: "evidence_not_found" | "value_not_in_evidence" | "invalid_format" | "evidence_too_short";
}

// --- LLM output schema -------------------------------------------------------
// Structured-output providers require every key to be present, so optional
// values are expressed as nullable / empty arrays.

const item = z.object({
  value: z.string().describe("Normalized value in Russian"),
  evidence: z.string().describe("Verbatim quote copied from the page text that contains this value"),
  source_url: z.string().describe("URL of the page the quote was copied from"),
});

export const extractionSchema = z.object({
  name: item.nullable().describe("Company name"),
  supplier_type: z
    .object({
      value: z.enum(["manufacturer", "distributor", "unknown"]),
      evidence: z.string(),
      source_url: z.string(),
    })
    .nullable(),
  categories: z.array(item).describe("Food product categories the company sells"),
  location: item.nullable().describe("City/region where the company itself is located"),
  delivery_regions: z.array(item).describe("Regions the company delivers to or works in"),
  phones: z.array(item),
  emails: z.array(item),
  messengers: z.array(item).describe("WhatsApp, Telegram, etc."),
  moq: item.nullable().describe("Minimum order quantity"),
  price: item.nullable().describe("Approximate price with units"),
  certificates: z.array(item).describe("Certificates and documents: ГОСТ, ТУ, ISO, HACCP, Halal, declarations"),
  delivery_terms: item.nullable(),
  inn: item.nullable().describe("INN (ИНН) tax id"),
});

export type ExtractionOutput = z.infer<typeof extractionSchema>;
export type ExtractionItem = z.infer<typeof item>;
