import { Sparkles } from "lucide-react";
import type { Assessment } from "@/lib/ranking/assessment";

/** LLM opinion, visually separated from verified facts. */
export function AssessmentBlock({ assessment }: { assessment: Assessment }) {
  if (assessment.reasons.length === 0 && assessment.risks.length === 0) return null;
  return (
    <section className="flex flex-col gap-1.5 rounded-lg border border-violet-200 bg-violet-50/60 p-3 text-sm">
      <p className="flex items-center gap-1 text-xs font-medium text-violet-900">
        <Sparkles className="size-3.5" aria-hidden />
        Оценка ИИ — мнение по найденным данным, не факт
      </p>
      {assessment.reasons.length > 0 && (
        <ul className="list-disc pl-5 text-emerald-900">
          {assessment.reasons.map((r) => <li key={r}>{r}</li>)}
        </ul>
      )}
      {assessment.risks.length > 0 && (
        <ul className="list-disc pl-5 text-amber-900">
          {assessment.risks.map((r) => <li key={r}>{r}</li>)}
        </ul>
      )}
    </section>
  );
}
