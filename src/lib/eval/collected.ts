import { readdirSync, readFileSync } from "node:fs";
import type { SearchEvent } from "@/lib/pipeline/events";
import type { Snapshot } from "@/lib/snapshots/snapshot";

export interface CollectedRun {
  query: { category: string; region: string } | null;
  events: SearchEvent[];
  source: string;
  /** Production captures carry a run id whose trace lives in search_runs. */
  runId: string | null;
}

/** Already collected results: seed snapshots and production stream captures. */
export function loadCollectedRuns(root = "."): CollectedRun[] {
  const runs: CollectedRun[] = [];
  for (const f of readdirSync(`${root}/data/seed`).filter((n) => n.endsWith(".json")).sort()) {
    const s = JSON.parse(readFileSync(`${root}/data/seed/${f}`, "utf8")) as Snapshot;
    runs.push({ query: s.query, events: s.events, source: "seed (локально, РФ)", runId: null });
  }
  for (const f of readdirSync(`${root}/data/eval-captures`).filter((n) => n.endsWith(".ndjson")).sort()) {
    const events = readFileSync(`${root}/data/eval-captures/${f}`, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as SearchEvent);
    const runId = events.find((e): e is Extract<SearchEvent, { type: "run" }> => e.type === "run")?.runId ?? null;
    runs.push({ query: null, events, source: "production (Vercel fra1)", runId });
  }
  return runs;
}
