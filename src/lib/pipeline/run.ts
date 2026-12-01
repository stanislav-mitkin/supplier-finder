import type { SearchRunStatus } from "@/lib/db/schema";
import { ConfigError } from "@/lib/env";
import type { ExtractionGenerator } from "@/lib/profile/extract";
import { extractProfile } from "@/lib/profile/extract";
import { isEmptyProfile } from "@/lib/profile/verify";
import type { SupplierProfile } from "@/lib/profile/types";
import type { SearchProvider } from "@/lib/search/types";
import { collectCandidates, MAX_CANDIDATES } from "./collect";
import type { Candidate } from "./domains";
import type { SearchEvent, Stage, TraceEntry } from "./events";
import { expandQuery, type ExpansionGenerator } from "./expand";
import { loadCandidatePages, type ExtractFallback } from "./pages";
import { normalizeQueryKey, type SearchQuery } from "./query";
import type { UsageReport } from "./usage";
import type { Assessment } from "@/lib/ranking/assessment";

const DEFAULT_TIME_BUDGET_MS = 240_000;
/** Reserves are processed only if at least this much time is left. */
const RESERVE_MIN_TIME_LEFT_MS = 90_000;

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
  /** Batch LLM assessment of all shown suppliers (relevance, reasons, risks). */
  assess?: (query: SearchQuery, profiles: SupplierProfile[]) => Promise<Record<string, Assessment>>;
  /** Resource accounting; its report is emitted before "done". */
  usage?: { report: () => UsageReport };
  /** Total time budget of the run; used to decide whether reserves fit. */
  timeBudgetMs?: number;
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
  const timeBudgetMs = deps.timeBudgetMs ?? DEFAULT_TIME_BUDGET_MS;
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
  // Extractions that failed with an LLM error (e.g. exhausted API balance).
  let extractionErrors = 0;
  const shown: SupplierProfile[] = [];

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
    if (deps.usage) {
      const usage = deps.usage.report();
      log("usage", usage);
      emit({ type: "usage", usage });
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

    const cached = await safeCacheGet(deps, [...collected.candidates, ...collected.reserve].map((c) => c.domain), log);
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
      shown.push(profile);
      emit({ type: "supplier", profile, cached: true });
    }

    // Wave 1: primary candidates. Wave 2: reserves replace empty results
    // while enough time budget remains.
    const fresh = collected.candidates.filter((c) => !cached.has(c.domain));
    const empties = await processWave(fresh, true);

    const reserves = collected.reserve.slice(0, empties);
    const timeLeft = timeBudgetMs - (now() - startedAt);
    if (reserves.length > 0 && !signal?.aborted && timeLeft >= RESERVE_MIN_TIME_LEFT_MS) {
      log("stage", { reserveWave: reserves.map((c) => c.domain) });
      for (const c of reserves) {
        const profile = cached.get(c.domain);
        if (!profile || suppliers >= MAX_CANDIDATES) continue;
        suppliers++;
        record.candidates.push({ domain: c.domain, sourceType: c.sourceType, outcome: "cached" });
        shown.push(profile);
        emit({ type: "supplier", profile, cached: true });
      }
      await processWave(reserves.filter((c) => !cached.has(c.domain)), false);
    } else if (reserves.length > 0) {
      for (const c of reserves) skip(c, "reserve_no_time");
    }

    if (deps.assess && shown.length > 0 && !signal?.aborted) {
      stage("assessing");
      try {
        emit({ type: "assessment", assessments: await deps.assess(query, shown) });
      } catch (err) {
        log("error", { assessment: err instanceof Error ? err.message : String(err) });
        if (!signal?.aborted) warn("Оценка ИИ недоступна — показан балл по проверенным данным");
      }
    }

    if (signal?.aborted) {
      warn("Время поиска истекло — показаны неполные результаты");
      return finish(suppliers > 0 ? "partial" : "failed", suppliers > 0 ? undefined : { code: "internal", message: "Время поиска истекло" });
    }
    // Nothing shown because the model failed (not because sites were empty):
    // report a provider outage so the user gets an explanation or a saved result.
    if (suppliers === 0 && extractionErrors > 0) {
      return finish("failed", {
        code: "provider",
        message: "Сервис извлечения данных сейчас недоступен — попробуйте позже или откройте один из примеров.",
      });
    }
    return finish("completed");
  } catch (err) {
    if (err instanceof ConfigError) return finish("failed", { code: "config", message: `Ошибка конфигурации сервера: ${err.message}` });
    return finish(suppliers > 0 ? "partial" : "failed", { code: "internal", message: err instanceof Error ? err.message : String(err) });
  }

  async function processWave(candidates: Candidate[], announce: boolean): Promise<number> {
    if (candidates.length === 0 || signal?.aborted) return 0;
    if (announce) stage("fetching");
    const loaded = await loadCandidatePages(candidates, { fallback: deps.fallback, abortSignal: signal });
    for (const r of loaded) for (const f of r.failures) log("fetch_failure", { domain: r.candidate.domain, ...f });
    if (announce) stage("extracting");
    let empty = 0;
    await Promise.all(
      loaded.map(async ({ candidate, pages }) => {
        if (signal?.aborted) return skip(candidate, "time_budget");
        const result = await extractProfile(candidate, pages, deps.extract);
        // A profile finished before the deadline is still valid; only calls
        // cut off by the deadline are dropped instead of shown as empty cards.
        if (result.error && signal?.aborted) return skip(candidate, "time_budget");
        if (result.rejected.length > 0) log("rejected", { domain: candidate.domain, fields: result.rejected });
        if (result.error) log("error", { domain: candidate.domain, extraction: result.error });

        if (result.error || isEmptyProfile(result.profile)) {
          empty++;
          if (result.error) extractionErrors++;
          const reason = result.error ? "extraction_failed" : result.profile.status === "no_data" ? "no_data" : "empty";
          record.candidates.push({ domain: candidate.domain, sourceType: candidate.sourceType, outcome: reason });
          emit({ type: "unavailable", domain: candidate.domain, url: candidate.url, reason });
          return;
        }
        if (suppliers >= MAX_CANDIDATES) return skip(candidate, "card_limit");
        suppliers++;
        record.candidates.push({ domain: candidate.domain, sourceType: candidate.sourceType, outcome: "ok" });
        shown.push(result.profile);
        emit({ type: "supplier", profile: result.profile, cached: false });
        if (deps.cache) {
          await deps.cache.save(result.profile).catch((err) => log("error", `cache save: ${String(err)}`));
        }
      }),
    );
    return empty;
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
    const cached = await deps.cache.get(domains);
    // Older cache entries may hold name-only profiles; reprocess them instead.
    for (const [domain, profile] of cached) if (isEmptyProfile(profile)) cached.delete(domain);
    return cached;
  } catch (err) {
    log("error", `cache read: ${String(err)}`);
    return new Map();
  }
}
