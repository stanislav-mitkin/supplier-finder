import "server-only";
import { inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { supplierCache } from "@/lib/db/schema";
import type { SupplierProfile } from "./types";

export const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function isFresh(extractedAt: Date | string, now: Date = new Date()): boolean {
  return now.getTime() - new Date(extractedAt).getTime() < CACHE_TTL_MS;
}

/** Returns fresh cached profiles keyed by domain; stale rows are ignored. */
export async function getCachedProfiles(domains: string[]): Promise<Map<string, SupplierProfile>> {
  const out = new Map<string, SupplierProfile>();
  if (domains.length === 0) return out;
  const rows = await getDb().select().from(supplierCache).where(inArray(supplierCache.domain, domains));
  for (const row of rows) {
    if (isFresh(row.extractedAt)) out.set(row.domain, row.profile as SupplierProfile);
  }
  return out;
}

/** Upserts a profile. Minimal "no_data" cards are not cached so they get retried. */
export async function saveProfile(profile: SupplierProfile): Promise<void> {
  if (profile.status !== "ok") return;
  const values = {
    domain: profile.domain,
    profile,
    sourceUrls: profile.sourceUrls,
    extractedAt: new Date(profile.extractedAt),
  };
  await getDb()
    .insert(supplierCache)
    .values(values)
    .onConflictDoUpdate({ target: supplierCache.domain, set: values });
}
