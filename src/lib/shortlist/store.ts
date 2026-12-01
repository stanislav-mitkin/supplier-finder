import { z } from "zod";
import { supplierProfileSchema } from "@/lib/profile/schema";
import type { SupplierProfile } from "@/lib/profile/types";

export const SHORTLIST_KEY = "supplier-finder:shortlist:v1";
export const NOTE_MAX = 2000;

const entrySchema = z.object({
  profile: supplierProfileSchema,
  query: z.object({ category: z.string().max(100), region: z.string().max(100) }),
  addedAt: z.string(),
  note: z.string().max(NOTE_MAX),
  contacted: z.boolean(),
});

export type ShortlistEntry = z.infer<typeof entrySchema>;

type KeyValueStorage = Pick<Storage, "getItem" | "setItem">;

/** Parses stored entries one by one; corrupted entries are dropped, never thrown. */
export function parseShortlist(raw: string | null): ShortlistEntry[] {
  if (!raw) return [];
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: ShortlistEntry[] = [];
  for (const item of data) {
    const parsed = entrySchema.safeParse(item);
    if (parsed.success && !out.some((e) => e.profile.domain === parsed.data.profile.domain)) out.push(parsed.data);
  }
  return out;
}

export function readShortlist(storage: KeyValueStorage): ShortlistEntry[] {
  return parseShortlist(storage.getItem(SHORTLIST_KEY));
}

export function writeShortlist(storage: KeyValueStorage, entries: ShortlistEntry[]): void {
  storage.setItem(SHORTLIST_KEY, JSON.stringify(entries));
}

export function addEntry(
  entries: ShortlistEntry[],
  profile: SupplierProfile,
  query: ShortlistEntry["query"],
  now: Date = new Date(),
): ShortlistEntry[] {
  if (entries.some((e) => e.profile.domain === profile.domain)) return entries;
  return [{ profile, query, addedAt: now.toISOString(), note: "", contacted: false }, ...entries];
}

export function removeEntry(entries: ShortlistEntry[], domain: string): ShortlistEntry[] {
  return entries.filter((e) => e.profile.domain !== domain);
}

export function updateEntry(
  entries: ShortlistEntry[],
  domain: string,
  patch: Partial<Pick<ShortlistEntry, "note" | "contacted">>,
): ShortlistEntry[] {
  return entries.map((e) =>
    e.profile.domain === domain
      ? { ...e, ...patch, note: (patch.note ?? e.note).slice(0, NOTE_MAX) }
      : e,
  );
}
