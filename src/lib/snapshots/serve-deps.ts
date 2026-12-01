import "server-only";
import { getEnv } from "@/lib/env";
import { createPipelineDeps } from "@/lib/pipeline/deps";
import type { SearchQuery } from "@/lib/pipeline/query";
import { runSearch } from "@/lib/pipeline/run";
import type { ServeDeps } from "./serve";
import { findDbSnapshot, saveSnapshot } from "./store";
import { checkAndConsume } from "@/lib/limits/store";

const HOUR_MS = 60 * 60 * 1000;

/** Wires serveSearch to the database and the live pipeline. */
export function createServeDeps(query: SearchQuery, signal: AbortSignal, ip: string): ServeDeps {
  let ttlHours = 24;
  let hasDb = false;
  try {
    const env = getEnv();
    ttlHours = env.SNAPSHOT_TTL_HOURS;
    hasDb = Boolean(env.DATABASE_URL);
  } catch {
    // Invalid env surfaces as a config error from the pipeline run below.
  }

  return {
    snapshotTtlMs: ttlHours * HOUR_MS,
    consume: hasDb ? () => checkAndConsume("search", ip) : undefined,
    findSnapshot: async (key, maxAgeMs) => {
      if (!hasDb) return null;
      const snapshot = await findDbSnapshot(key, maxAgeMs);
      return snapshot ? { snapshot, source: "cache" } : null;
    },
    saveSnapshot: async (runId, snapshot) => {
      if (hasDb) await saveSnapshot(runId, snapshot);
    },
    run: async (emit) => {
      try {
        await runSearch(query, createPipelineDeps(signal), emit, signal);
      } catch (err) {
        // Only env parsing in createPipelineDeps can throw; runSearch never does.
        emit({ type: "error", code: "config", message: `Ошибка конфигурации сервера: ${err instanceof Error ? err.message : String(err)}` });
        emit({ type: "done", status: "failed", suppliers: 0, durationMs: 0 });
      }
    },
    log: (message) => console.error(`[search] ${message}`),
  };
}
