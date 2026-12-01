"use client";

import { LayoutGrid, Table2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { SupplierProfile } from "@/lib/profile/types";
import type { Assessment } from "@/lib/ranking/assessment";
import { FILTERS, rankAndFilter, type FilterKey } from "@/lib/ranking/view";
import { cn } from "@/lib/utils";
import { SupplierCard } from "./supplier-card";
import { SupplierTable } from "./supplier-table";
import type { SupplierEntry } from "./use-search-stream";

export function ResultsView({
  suppliers,
  region,
  assessments,
  finished,
  renderActions,
}: {
  suppliers: SupplierEntry[];
  region: string;
  assessments: Record<string, Assessment> | null;
  finished: boolean;
  renderActions?: (profile: SupplierProfile) => ReactNode;
}) {
  const [filters, setFilters] = useState<Set<FilterKey>>(new Set());
  const rows = useMemo(
    () => rankAndFilter(suppliers, { region, filters, assessments, sortByScore: finished }),
    [suppliers, region, filters, assessments, finished],
  );
  const toggle = (key: FilterKey) =>
    setFilters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Фильтры">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filters.has(f.key)}
            onClick={() => toggle(f.key)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors",
              filters.has(f.key) ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-muted",
            )}
          >
            {f.label}
          </button>
        ))}
        <span className="ml-1 text-xs text-muted-foreground tabular-nums">
          {rows.length} из {suppliers.length}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-sm text-muted-foreground">
          Нет поставщиков под фильтры
          <Button variant="outline" size="sm" onClick={() => setFilters(new Set())}>Сбросить фильтры</Button>
        </div>
      ) : (
        <Tabs defaultValue="cards">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {finished ? "Отсортировано по баллу. " : "Порядок обновится после завершения поиска. "}
              Нажмите на значение, чтобы увидеть цитату с сайта.
            </p>
            <TabsList>
              <TabsTrigger value="cards"><LayoutGrid className="size-4" aria-hidden />Карточки</TabsTrigger>
              <TabsTrigger value="table"><Table2 className="size-4" aria-hidden />Таблица</TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="cards" className="mt-3">
            <div className="grid gap-4 md:grid-cols-2">
              {rows.map(({ entry, score, assessment }) => (
                <SupplierCard
                  key={entry.profile.domain}
                  profile={entry.profile}
                  cached={entry.cached}
                  score={score}
                  assessment={assessment}
                  actions={renderActions?.(entry.profile)}
                />
              ))}
            </div>
          </TabsContent>
          <TabsContent value="table" className="mt-3">
            <SupplierTable rows={rows} region={region} renderActions={renderActions} />
          </TabsContent>
        </Tabs>
      )}
    </section>
  );
}
