import "server-only";
import { and, desc, eq, gte, isNotNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { searchRuns } from "@/lib/db/schema";
import type { Snapshot } from "./snapshot";

export async function saveSnapshot(runId: string, snapshot: Snapshot): Promise<void> {
  await getDb().update(searchRuns).set({ result: snapshot }).where(eq(searchRuns.id, runId));
}

/** Freshest stored snapshot for the key, optionally limited by age. */
export async function findDbSnapshot(normalizedKey: string, maxAgeMs: number | null): Promise<Snapshot | null> {
  const conditions = [
    eq(searchRuns.normalizedKey, normalizedKey),
    eq(searchRuns.status, "completed"),
    isNotNull(searchRuns.result),
  ];
  if (maxAgeMs !== null) conditions.push(gte(searchRuns.finishedAt, new Date(Date.now() - maxAgeMs)));
  const [row] = await getDb()
    .select({ result: searchRuns.result })
    .from(searchRuns)
    .where(and(...conditions))
    .orderBy(desc(searchRuns.finishedAt))
    .limit(1);
  return (row?.result as Snapshot | undefined) ?? null;
}
