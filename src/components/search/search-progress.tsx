"use client";

import { Check, Loader2 } from "lucide-react";
import type { Stage } from "@/lib/pipeline/events";
import { cn } from "@/lib/utils";
import type { SearchState } from "./use-search-stream";

const STEPS: Array<{ stage: Exclude<Stage, "done">; label: string }> = [
  { stage: "expanding", label: "Формулируем запросы" },
  { stage: "searching", label: "Ищем в интернете" },
  { stage: "fetching", label: "Открываем сайты" },
  { stage: "extracting", label: "Извлекаем и проверяем данные" },
  { stage: "assessing", label: "Сравниваем поставщиков" },
];

export function SearchProgress({ state }: { state: SearchState }) {
  const current = state.stage === "done" ? STEPS.length : STEPS.findIndex((s) => s.stage === state.stage);
  const running = state.phase === "running";
  const total = state.candidates.length;

  return (
    <section aria-live="polite" className="flex flex-col gap-3 rounded-xl border bg-muted/40 p-4">
      <ol className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {STEPS.map((step, i) => {
          const done = i < current || state.phase === "finished";
          const active = i === current && running;
          return (
            <li key={step.stage} className={cn("flex items-center gap-1.5", !done && !active && "text-muted-foreground")}>
              {done ? (
                <Check className="size-4 text-emerald-600" aria-hidden />
              ) : active ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <span className="size-4 rounded-full border" aria-hidden />
              )}
              {step.label}
              {step.stage === "extracting" && total > 0 && (
                <span className="tabular-nums text-muted-foreground">
                  {state.suppliers.length + state.unavailable.length}/{total}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {state.phrasings.length > 0 && (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer select-none">Поисковые формулировки ({state.phrasings.length})</summary>
          <ul className="mt-1 list-disc pl-5">
            {state.phrasings.map((p) => <li key={p}>{p}</li>)}
          </ul>
        </details>
      )}
    </section>
  );
}
