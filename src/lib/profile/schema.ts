import { z } from "zod";
import type { SupplierProfile } from "./types";

// Runtime schema for profiles coming from untrusted places (localStorage,
// request bodies). Oversized strings and lists are trimmed, not rejected:
// a real supplier with a long assortment must stay usable, while prompts
// and storage stay bounded. Structural errors are still rejected.
const str = (max: number) => z.string().transform((s) => s.slice(0, max));
const list = <T extends z.ZodType>(item: T, max: number) => z.array(item).transform((xs) => xs.slice(0, max));

const factSchema = z.object({
  value: str(300),
  evidence: str(600),
  sourceUrl: str(2000),
});

const facts = list(factSchema, 20);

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
  sourceUrls: list(str(2000), 10),
  extractedAt: str(40),
  status: z.enum(["ok", "no_data"]),
}) satisfies z.ZodType<SupplierProfile>;
