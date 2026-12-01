"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { SupplierScore } from "@/lib/ranking/score";
import { cn } from "@/lib/utils";

function tone(total: number): string {
  if (total >= 60) return "bg-emerald-100 text-emerald-900 ring-emerald-300";
  if (total >= 35) return "bg-amber-100 text-amber-900 ring-amber-300";
  return "bg-muted text-muted-foreground ring-border";
}

/** Score pill; opens the per-component breakdown. */
export function ScoreBadge({ score }: { score: SupplierScore }) {
  const pending = score.components.some((c) => c.pending);
  return (
    <Popover>
      <PopoverTrigger
        className={cn("inline-flex items-baseline gap-0.5 rounded-md px-2 py-0.5 text-sm font-semibold tabular-nums ring-1", tone(score.total))}
        aria-label={`Балл ${score.total} из ${score.max}. Показать разбор`}
      >
        {score.total}
        <span className="text-xs font-normal opacity-70">/{score.max}</span>
        {pending && <span className="ml-0.5 text-xs font-normal opacity-70">…</span>}
      </PopoverTrigger>
      <PopoverContent className="w-80" side="bottom" align="start">
        <p className="font-medium">Из чего складывается балл</p>
        <ul className="flex flex-col gap-1.5">
          {score.components.map((c) => (
            <li key={c.key} className="grid grid-cols-[1fr_auto] gap-x-2 text-sm">
              <span>{c.label}</span>
              <span className="tabular-nums text-muted-foreground">{c.pending ? "—" : `${c.points}/${c.max}`}</span>
              <span className="col-span-2 text-xs text-muted-foreground">{c.reason}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">Все составляющие, кроме релевантности, считаются по проверенным данным с сайта.</p>
      </PopoverContent>
    </Popover>
  );
}
