import { z } from "zod";
import type { SupplierProfile } from "./types";

// Runtime schema for profiles coming from untrusted places (localStorage,
// request bodies). Lengths are capped to keep prompts and storage bounded.
const str = (max: number) => z.string().max(max);

const factSchema = z.object({
  value: str(300),
  evidence: str(600),
  sourceUrl: str(2000),
});

const facts = z.array(factSchema).max(20);

export const supplierProfileSchema = z.object({
  domain: str(253),
  name: str(300),
  website: str(2000),
  sourceType: z.enum(["supplier_site", "aggregator"]),
  supplierType: factSchema.extend({ value: z.enum(["manufacturer", "distributor", "unknown"]) }).nullable(),
  categories: facts,
  location: factSchema.nullable(),
  deliveryRegions: facts,
  phones: facts,
  emails: facts,
  messengers: facts,
  moq: factSchema.nullable(),
  price: factSchema.nullable(),
  certificates: facts,
  deliveryTerms: factSchema.nullable(),
  inn: factSchema.nullable(),
  sourceUrls: z.array(str(2000)).max(10),
  extractedAt: str(40),
  status: z.enum(["ok", "no_data"]),
}) satisfies z.ZodType<SupplierProfile>;
