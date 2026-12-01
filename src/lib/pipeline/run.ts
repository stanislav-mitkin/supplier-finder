import type { SearchRunStatus } from "@/lib/db/schema";
import { ConfigError } from "@/lib/env";
import type { ExtractionGenerator } from "@/lib/profile/extract";
import { extractProfile } from "@/lib/profile/extract";
import type { SupplierProfile } from "@/lib/profile/types";
import type { SearchProvider } from "@/lib/search/types";
import { collectCandidates } from "./collect";
import type { Candidate } from "./domains";
import type { SearchEvent, Stage, TraceEntry } from "./events";
import { expandQuery, type ExpansionGenerator } from "./expand";
import { loadCandidatePages, type ExtractFallback } from "./pages";
import { normalizeQueryKey, type SearchQuery } from "./query";

export interface RunRecord {
  status: SearchRunStatus;
  phrasings: string[];
  candidates: Array<{ domain: string; sourceType: string; outcome: string }>;
  trace: TraceEntry[];
  error?: string;
}

export interface PipelineDeps {
  /** Resolved lazily so configuration errors surface as a failed run. */
  getProvider: () => SearchProvider;
  expand: ExpansionGenerator;
  extract: ExtractionGenerator;
  fallback?: ExtractFallback;
  cache?: {
    get: (domains: string[]) => Promise<Map<string, SupplierProfile>>;
    save: (profile: SupplierProfile) => Promise<void>;
  };
  runs?: {
    create: (query: SearchQuery, normalizedKey: string) => Promise<string>;
    finish: (runId: string, record: RunRecord) => Promise<void>;
  };
  now?: () => number;
}

/**
 * Executes the whole search pipeline, emitting events as soon as data is
 * ready. Never throws: every failure ends in a `done` (and possibly `error`)
 * event and a persisted run record. `signal` aborting means the time budget
 * ran out; already emitted suppliers stay valid and the run becomes partial.
 */
export async function runSearch(
  query: SearchQuery,
  deps: PipelineDeps,
  emit: (event: SearchEvent) => void,
  signal?: AbortSignal,
): Promise<RunRecord> {
  const now = deps.now ?? Date.now;
  const startedAt = now();
  const trace: TraceEntry[] = [];
  const record: RunRecord = { status: "running", phrasings: [], candidates: [], trace };
  const log = (kind: TraceEntry["kind"], data: unknown) => trace.push({ at: now() - startedAt, kind, data });
  const stage = (s: Stage) => {
    log("stage", s);
    emit({ type: "stage", stage: s });
  };
  const warn = (message: string) => {
    log("warning", message);
    emit({ type: "warning", message });
  };
  let suppliers = 0;

  let runId: string | null = null;
  try {
    runId = deps.runs ? await deps.runs.create(query, normalizeQueryKey(query)) : null;
  } catch (err) {
    log("error", `run record not created: ${String(err)}`);
  }
  emit({ type: "run", runId });

  const finish = async (status: SearchRunStatus, error?: { code: "config" | "provider" | "no_results" | "internal"; message: string }) => {
    record.status = status;
    if (error) {
      record.error = error.message;
      log("error", error);
      emit({ type: "error", ...error });
    }
    emit({ type: "stage", stage: "done" });
    emit({ type: "done", status, suppliers, durationMs: now() - startedAt });
    if (runId && deps.runs) {
      try {
        await deps.runs.finish(runId, record);
      } catch (err) {
        log("error", `run record not saved: ${String(err)}`);
      }
    }
    return record;
  };

  try {
    const provider = deps.getProvider();

    stage("expanding");
    const expansion = await expandQuery(query, deps.expand);
    record.phrasings = expansion.phrasings;
    if (expansion.usedFallback) warn(`Расширение запроса недоступно, ищем по базовой формулировке (${expansion.error})`);
    emit({ type: "phrasings", phrasings: expansion.phrasings, usedFallback: expansion.usedFallback });

    stage("searching");
    const collected = await collectCandidates(provider, expansion.phrasings, signal);
    for (const e of collected.errors) log("error", e);
    if (collected.candidates.length === 0) {
      const allFailed = collected.errors.length === expansion.phrasings.length;
      return finish("failed", allFailed
        ? { code: "provider", message: `Поисковый провайдер недоступен: ${collected.errors[0]?.error ?? "unknown error"}` }
        : { code: "no_results", message: "По запросу не найдено ни одного поставщика. Попробуйте другую формулировку или соседний регион." });
    }
    if (collected.errors.length > 0) warn(`Часть поисковых запросов не выполнена (${collected.errors.length} из ${expansion.phrasings.length})`);

    const cached = await safeCacheGet(deps, collected.candidates.map((c) => c.domain), log);
    emit({
      type: "candidates",
      candidates: collected.candidates.map((c) => ({ domain: c.domain, url: c.url, sourceType: c.sourceType, cached: cached.has(c.domain) })),
    });

    // Cached suppliers appear immediately.
    for (const c of collected.candidates) {
      const profile = cached.get(c.domain);
      if (!profile) continue;
      suppliers++;
      record.candidates.push({ domain: c.domain, sourceType: c.sourceType, outcome: "cached" });
      emit({ type: "supplier", profile, cached: true });
    }

    const fresh = collected.candidates.filter((c) => !cached.has(c.domain));
    if (fresh.length > 0 && !signal?.aborted) {
      stage("fetching");
      const loaded = await loadCandidatePages(fresh, { fallback: deps.fallback, abortSignal: signal });
      for (const r of loaded) for (const f of r.failures) log("fetch_failure", { domain: r.candidate.domain, ...f });

      stage("extracting");
      await Promise.all(
        loaded.map(async ({ candidate, pages }) => {
          if (signal?.aborted) return skip(candidate, "time_budget");
          const result = await extractProfile(candidate, pages, deps.extract);
          // A profile finished before the deadline is still valid; only calls
          // cut off by the deadline are dropped instead of shown as empty cards.
          if (result.error && signal?.aborted) return skip(candidate, "time_budget");
          if (result.rejected.length > 0) log("rejected", { domain: candidate.domain, fields: result.rejected });
          if (result.error) log("error", { domain: candidate.domain, extraction: result.error });
          suppliers++;
          record.candidates.push({
            domain: candidate.domain,
            sourceType: candidate.sourceType,
            outcome: result.error ? "extraction_failed" : result.profile.status,
          });
          emit({ type: "supplier", profile: result.profile, cached: false });
          if (!result.error && deps.cache) {
            await deps.cache.save(result.profile).catch((err) => log("error", `cache save: ${String(err)}`));
          }
        }),
      );
    }

    if (signal?.aborted) {
      warn("Время поиска истекло — показаны неполные результаты");
      return finish(suppliers > 0 ? "partial" : "failed", suppliers > 0 ? undefined : { code: "internal", message: "Время поиска истекло" });
    }
    return finish("completed");
  } catch (err) {
    if (err instanceof ConfigError) return finish("failed", { code: "config", message: `Ошибка конфигурации сервера: ${err.message}` });
    return finish(suppliers > 0 ? "partial" : "failed", { code: "internal", message: err instanceof Error ? err.message : String(err) });
  }

  function skip(candidate: Candidate, reason: string) {
    record.candidates.push({ domain: candidate.domain, sourceType: candidate.sourceType, outcome: `skipped:${reason}` });
  }
}

async function safeCacheGet(
  deps: PipelineDeps,
  domains: string[],
  log: (kind: TraceEntry["kind"], data: unknown) => void,
): Promise<Map<string, SupplierProfile>> {
  if (!deps.cache) return new Map();
  try {
    return await deps.cache.get(domains);
  } catch (err) {
    log("error", `cache read: ${String(err)}`);
    return new Map();
  }
}
