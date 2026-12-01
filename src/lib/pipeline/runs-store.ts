import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { searchRuns } from "@/lib/db/schema";
import type { SearchQuery } from "./query";
import type { RunRecord } from "./run";

export async function createRun(query: SearchQuery, normalizedKey: string): Promise<string> {
  const [row] = await getDb()
    .insert(searchRuns)
    .values({ queryCategory: query.category, queryRegion: query.region, normalizedKey })
    .returning({ id: searchRuns.id });
  return row.id;
}

export async function finishRun(runId: string, record: RunRecord): Promise<void> {
  await getDb()
    .update(searchRuns)
    .set({
      status: record.status,
      phrasings: record.phrasings,
      candidates: record.candidates,
      trace: record.trace,
      error: record.error ?? null,
      finishedAt: new Date(),
    })
    .where(eq(searchRuns.id, runId));
}
