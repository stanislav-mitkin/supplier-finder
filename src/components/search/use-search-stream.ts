"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import type { SearchRunStatus } from "@/lib/db/schema";
import type { CandidateInfo, SearchEvent, Stage } from "@/lib/pipeline/events";
import type { FieldErrors, SearchQuery } from "@/lib/pipeline/query";
import type { UsageReport } from "@/lib/pipeline/usage";
import type { Assessment } from "@/lib/ranking/assessment";
import type { SupplierProfile } from "@/lib/profile/types";

export interface SupplierEntry {
  profile: SupplierProfile;
  cached: boolean;
}

export interface SearchState {
  /** The query this state belongs to (the form may be edited meanwhile). */
  query: SearchQuery | null;
  phase: "idle" | "running" | "finished";
  stage: Stage | null;
  phrasings: string[];
  candidates: CandidateInfo[];
  suppliers: SupplierEntry[];
  unavailable: Array<{ domain: string; url: string; reason: string }>;
  warnings: string[];
  error: string | null;
  errorCode: string | null;
  fieldErrors: FieldErrors;
  status: SearchRunStatus | null;
  /** True when the stream ended without a "done" event (network / function cut-off). */
  interrupted: boolean;
  durationMs: number | null;
  usage: UsageReport | null;
  assessments: Record<string, Assessment> | null;
  /** Set when the result is a replayed snapshot instead of a live run. */
  snapshot: { source: "cache" | "seed"; reason: "recent" | "fallback" | "limited"; completedAt: string } | null;
}

const initial: SearchState = {
  query: null,
  phase: "idle",
  stage: null,
  phrasings: [],
  candidates: [],
  suppliers: [],
  unavailable: [],
  warnings: [],
  error: null,
  errorCode: null,
  fieldErrors: {},
  status: null,
  interrupted: false,
  durationMs: null,
  usage: null,
  assessments: null,
  snapshot: null,
};

function reduce(state: SearchState, event: SearchEvent): SearchState {
  switch (event.type) {
    case "run":
      return state;
    case "snapshot":
      // A fallback replay may follow a failed live run: clear its error and results.
      return {
        ...state,
        phase: "running",
        error: null,
        errorCode: null,
        suppliers: [],
        unavailable: [],
        snapshot: { source: event.source, reason: event.reason, completedAt: event.completedAt },
      };
    case "stage":
      return { ...state, stage: event.stage };
    case "phrasings":
      return { ...state, phrasings: event.phrasings };
    case "candidates":
      return { ...state, candidates: event.candidates };
    case "supplier":
      return { ...state, suppliers: [...state.suppliers, { profile: event.profile, cached: event.cached }] };
    case "unavailable":
      return { ...state, unavailable: [...state.unavailable, { domain: event.domain, url: event.url, reason: event.reason }] };
    case "assessment":
      return { ...state, assessments: event.assessments };
    case "usage":
      return { ...state, usage: event.usage };
    case "warning":
      return { ...state, warnings: [...state.warnings, event.message] };
    case "error":
      return { ...state, error: event.message, errorCode: event.code };
    case "done":
      return { ...state, phase: "finished", status: event.status, durationMs: event.durationMs };
  }
}

export function useSearchStream() {
  const [state, setState] = useState<SearchState>(initial);
  const abortRef = useRef<AbortController | null>(null);

  const start = useCallback(async (query: SearchQuery, options: { fresh?: boolean } = {}) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ ...initial, query, phase: "running" });

    let sawDone = false;
    try {
      const res = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...query, fresh: options.fresh === true }),
        signal: controller.signal,
      });
      if (res.status === 400) {
        const body = (await res.json()) as { errors: FieldErrors };
        setState({ ...initial, fieldErrors: body.errors });
        return;
      }
      if (!res.ok || !res.body) throw new Error(`сервер ответил ${res.status}`);

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as SearchEvent;
          if (event.type === "done") sawDone = true;
          if (event.type === "error") toast.error("Поиск не выполнен", { description: event.message });
          setState((s) => reduce(s, event));
        }
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      toast.error("Соединение с сервером прервано", { description: "Показаны результаты, полученные до сбоя. Попробуйте повторить поиск." });
      setState((s) => ({ ...s, error: s.error ?? `Соединение прервано: ${err instanceof Error ? err.message : String(err)}` }));
    }
    if (!sawDone && !controller.signal.aborted) {
      setState((s) => ({ ...s, phase: "finished", interrupted: true, status: s.suppliers.length > 0 ? "partial" : "failed" }));
    }
  }, []);

  return { state, start };
}
