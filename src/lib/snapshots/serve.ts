import type { SearchEvent } from "@/lib/pipeline/events";
import { normalizeQueryKey, type SearchQuery } from "@/lib/pipeline/query";
import type { LimitDecision } from "@/lib/limits/limits";
import { limitMessage } from "@/lib/limits/limits";
import { replaySnapshot, SnapshotRecorder, type Snapshot, type SnapshotSource } from "./snapshot";

const FALLBACK_CODES = new Set(["provider", "config", "internal"]);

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
  /** Checks limits and records a paid search; replays never call it. */
  consume?: () => Promise<LimitDecision>;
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

  const decision = await safeConsume(deps, log);
  if (!decision.ok) {
    const any = await safeFind(deps, key, null, log);
    if (any) {
      replaySnapshot(any.snapshot, any.source, "limited", emit);
      return;
    }
    emit({ type: "error", code: "limited", message: limitMessage(decision, "search"), retryAfterSec: decision.retryAfterSec });
    emit({ type: "stage", stage: "done" });
    emit({ type: "done", status: "failed", suppliers: 0, durationMs: 0 });
    return;
  }

  const recorder = new SnapshotRecorder();
  await deps.run((event) => {
    recorder.capture(event);
    emit(event);
  });

  // Provider/config outage with nothing shown: fall back to any saved result.
  if (recorder.status === "failed" && recorder.suppliers === 0 && recorder.errorCode && FALLBACK_CODES.has(recorder.errorCode)) {
    const any = await safeFind(deps, key, null, log);
    if (any) {
      replaySnapshot(any.snapshot, any.source, "fallback", emit);
      return;
    }
  }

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

/** A limits outage must not take the demo down: the search is allowed and logged. */
async function safeConsume(deps: ServeDeps, log: (m: string) => void): Promise<LimitDecision> {
  if (!deps.consume) return { ok: true };
  try {
    return await deps.consume();
  } catch (err) {
    log(`limit check failed, allowing search: ${String(err)}`);
    return { ok: true };
  }
}
