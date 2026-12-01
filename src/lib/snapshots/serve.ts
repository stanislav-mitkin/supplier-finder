import type { SearchEvent } from "@/lib/pipeline/events";
import { normalizeQueryKey, type SearchQuery } from "@/lib/pipeline/query";
import { replaySnapshot, SnapshotRecorder, type Snapshot, type SnapshotSource } from "./snapshot";

export interface FoundSnapshot {
  snapshot: Snapshot;
  source: SnapshotSource;
}

export interface ServeDeps {
  /** Freshest snapshot for the key; `maxAgeMs: null` means any age. */
  findSnapshot: (normalizedKey: string, maxAgeMs: number | null) => Promise<FoundSnapshot | null>;
  /** Runs the live pipeline, emitting its events. */
  run: (emit: (event: SearchEvent) => void) => Promise<void>;
  saveSnapshot: (runId: string, snapshot: Snapshot) => Promise<void>;
  snapshotTtlMs: number;
  log?: (message: string) => void;
}

/**
 * Serves one search request: replays a recent snapshot when allowed,
 * otherwise runs the pipeline and saves a snapshot of a completed run.
 */
export async function serveSearch(
  query: SearchQuery,
  options: { fresh: boolean },
  deps: ServeDeps,
  emit: (event: SearchEvent) => void,
): Promise<void> {
  const key = normalizeQueryKey(query);
  const log = deps.log ?? (() => {});

  if (!options.fresh) {
    const recent = await safeFind(deps, key, deps.snapshotTtlMs, log);
    if (recent) {
      replaySnapshot(recent.snapshot, recent.source, "recent", emit);
      return;
    }
  }

  const recorder = new SnapshotRecorder();
  await deps.run((event) => {
    recorder.capture(event);
    emit(event);
  });

  const snapshot = recorder.build(query, key);
  if (snapshot && recorder.runId) {
    await deps.saveSnapshot(recorder.runId, snapshot).catch((err) => log(`snapshot save failed: ${String(err)}`));
  }
}

async function safeFind(deps: ServeDeps, key: string, maxAgeMs: number | null, log: (m: string) => void) {
  try {
    return await deps.findSnapshot(key, maxAgeMs);
  } catch (err) {
    log(`snapshot lookup failed: ${String(err)}`);
    return null;
  }
}
