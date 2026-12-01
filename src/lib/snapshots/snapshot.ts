import type { SearchEvent } from "@/lib/pipeline/events";
import type { SearchQuery } from "@/lib/pipeline/query";

/** Events that make up a finished result; progress/stage events are not stored. */
const KEPT: ReadonlySet<SearchEvent["type"]> = new Set(["phrasings", "supplier", "unavailable", "assessment", "usage"]);

export interface Snapshot {
  version: 1;
  query: SearchQuery;
  normalizedKey: string;
  completedAt: string;
  events: SearchEvent[];
}

export type SnapshotSource = "cache" | "seed";
export type SnapshotReason = "recent" | "fallback" | "limited";

/** Collects result events of a live run so a completed run can be saved. */
export class SnapshotRecorder {
  private readonly events: SearchEvent[] = [];
  runId: string | null = null;
  status: string | null = null;
  suppliers = 0;
  errorCode: string | null = null;

  capture(event: SearchEvent): void {
    if (event.type === "error") this.errorCode = event.code;
    if (event.type === "run") this.runId = event.runId;
    if (event.type === "done") this.status = event.status;
    if (event.type === "supplier") this.suppliers++;
    if (KEPT.has(event.type)) this.events.push(event);
  }

  /** A snapshot only for runs that ended `completed`; otherwise null. */
  build(query: SearchQuery, normalizedKey: string, now: Date = new Date()): Snapshot | null {
    if (this.status !== "completed") return null;
    return { version: 1, query, normalizedKey, completedAt: now.toISOString(), events: [...this.events] };
  }
}

/** Streams a stored result as if it were a run, prefixed by a `snapshot` marker. */
export function replaySnapshot(
  snapshot: Snapshot,
  source: SnapshotSource,
  reason: SnapshotReason,
  emit: (event: SearchEvent) => void,
): void {
  emit({ type: "snapshot", source, reason, completedAt: snapshot.completedAt });
  let suppliers = 0;
  for (const event of snapshot.events) {
    if (event.type === "supplier") suppliers++;
    emit(event);
  }
  emit({ type: "stage", stage: "done" });
  emit({ type: "done", status: "completed", suppliers, durationMs: 0 });
}

export function isFresh(snapshot: Snapshot, maxAgeMs: number, now: Date = new Date()): boolean {
  return now.getTime() - new Date(snapshot.completedAt).getTime() <= maxAgeMs;
}
