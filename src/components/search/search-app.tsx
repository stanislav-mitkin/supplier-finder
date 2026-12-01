"use client";

import { AlertTriangle, Search } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SearchQuery } from "@/lib/pipeline/query";
import type { SupplierProfile } from "@/lib/profile/types";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ShortlistButton, ShortlistPanel } from "@/components/shortlist/shortlist-panel";
import { useShortlist } from "@/components/shortlist/use-shortlist";
import type { ShortlistEntry } from "@/lib/shortlist/store";
import { toast } from "sonner";
import { RfqDialog } from "@/components/rfq/rfq-dialog";
import { SearchProgress } from "./search-progress";
import { SnapshotBanner } from "./snapshot-banner";
import { EXAMPLES } from "@/lib/snapshots/examples";
import { ResultsView } from "./results-view";
import { useSearchStream } from "./use-search-stream";
import { formatUsage } from "./format-usage";

const UNAVAILABLE_REASON: Record<string, string> = {
  no_data: "сайт не открылся",
  empty: "нет проверяемых данных",
  extraction_failed: "ошибка обработки",
};

function SearchSection({ renderActions }: { renderActions: (profile: SupplierProfile, query: SearchQuery) => ReactNode }) {
  const { state, start } = useSearchStream();
  const [query, setQuery] = useState<SearchQuery>({ category: "", region: "" });
  const running = state.phase === "running";

  const submit = (q: SearchQuery) => {
    setQuery(q);
    void start(q);
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit(query);
  };

  const incomplete = state.phase === "finished" && (state.interrupted || state.status === "partial");

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-xs">
        <div className="grid gap-3 sm:grid-cols-[1fr_16rem_auto] sm:items-start">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="category">Что ищем</Label>
            <Input
              id="category"
              placeholder="Например, сыр моцарелла"
              value={query.category}
              onChange={(e) => setQuery({ ...query, category: e.target.value })}
              aria-invalid={Boolean(state.fieldErrors.category)}
              aria-describedby={state.fieldErrors.category ? "category-error" : undefined}
            />
            {state.fieldErrors.category && <p id="category-error" className="text-xs text-destructive">{state.fieldErrors.category}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="region">Регион</Label>
            <Input
              id="region"
              placeholder="Город или область"
              value={query.region}
              onChange={(e) => setQuery({ ...query, region: e.target.value })}
              aria-invalid={Boolean(state.fieldErrors.region)}
              aria-describedby={state.fieldErrors.region ? "region-error" : undefined}
            />
            {state.fieldErrors.region && <p id="region-error" className="text-xs text-destructive">{state.fieldErrors.region}</p>}
          </div>
          <Button type="submit" disabled={running} className="sm:mt-[1.375rem]">
            <Search className="size-4" aria-hidden />
            {running ? "Ищем…" : "Найти поставщиков"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span>Примеры:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={`${ex.category}-${ex.region}`}
              type="button"
              disabled={running}
              onClick={() => submit(ex)}
              className="rounded-full border bg-background px-2.5 py-1 hover:bg-muted disabled:opacity-50"
            >
              {ex.category} · {ex.region}
            </button>
          ))}
        </div>
      </form>

      {state.snapshot && state.query ? (
        <SnapshotBanner
          snapshot={state.snapshot}
          disabled={running}
          onRefresh={() => state.query && void start(state.query, { fresh: true })}
        />
      ) : (
        state.phase !== "idle" && <SearchProgress state={state} />
      )}

      {state.error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <div className="flex flex-col gap-2">
            <p>{state.error}</p>
            {state.errorCode === "limited" && (
              <p className="text-muted-foreground">Примеры под формой работают без лимита — откройте любой из них.</p>
            )}
            {state.suppliers.length === 0 && state.errorCode !== "limited" && (
              <Button variant="outline" size="sm" className="w-fit" onClick={() => submit(query)}>Повторить поиск</Button>
            )}
          </div>
        </div>
      )}

      {incomplete && !state.error && (
        <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Результаты неполные: поиск был прерван. Показаны поставщики, которых успели обработать.
        </p>
      )}
      {state.warnings.length > 0 && (
        <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
          {state.warnings.map((w) => <li key={w}>⚠ {w}</li>)}
        </ul>
      )}

      {state.suppliers.length > 0 && state.query && (
        <ResultsView
          suppliers={state.suppliers}
          region={state.query.region}
          assessments={state.assessments}
          finished={state.phase === "finished"}
          renderActions={(profile) => renderActions(profile, state.query!)}
        />
      )}

      {state.unavailable.length > 0 && (
        <details className="rounded-xl border bg-muted/30 p-3 text-sm">
          <summary className="cursor-pointer select-none text-muted-foreground">
            Не удалось извлечь данные ({state.unavailable.length})
          </summary>
          <p className="mt-2 text-xs text-muted-foreground">
            Сайт не открылся, оказался страницей-списком или не содержит проверяемых фактов. Источник можно открыть вручную.
          </p>
          <ul className="mt-2 flex flex-col gap-1">
            {state.unavailable.map((u) => (
              <li key={u.domain}>
                <a href={u.url} target="_blank" rel="noopener noreferrer" className="text-sky-700 hover:underline">
                  {u.domain}
                </a>
                <span className="ml-2 text-xs text-muted-foreground">{UNAVAILABLE_REASON[u.reason] ?? u.reason}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {state.phase === "finished" && state.suppliers.length > 0 && (
        <p className="text-center text-xs text-muted-foreground">
          Найдено {state.suppliers.length} поставщиков
          {state.durationMs ? ` за ${Math.round(state.durationMs / 1000)} с` : ""}
          {state.usage && ` · ${formatUsage(state.usage)}`}
        </p>
      )}
    </div>
  );
}

export function SearchApp() {
  const shortlist = useShortlist();

  const toggleShortlist = (profile: SupplierProfile, query: SearchQuery) => {
    if (shortlist.has(profile.domain)) {
      removeFromShortlist(profile.domain);
      return;
    }
    const result = shortlist.add(profile, query);
    if (result.ok) toast.success("Добавлено в шортлист", { description: profile.name });
    else toast.error("Не удалось добавить в шортлист", { description: result.error });
  };

  const removeFromShortlist = (domain: string) => {
    const entry = shortlist.entries.find((e) => e.profile.domain === domain);
    const result = shortlist.remove(domain);
    if (!result.ok) {
      toast.error("Не удалось убрать из шортлиста", { description: result.error });
      return;
    }
    toast("Убрано из шортлиста", {
      description: entry?.profile.name,
      action: entry
        ? {
            label: "Вернуть",
            onClick: () => {
              const restored = shortlist.restore(entry);
              if (!restored.ok) toast.error("Не удалось вернуть запись", { description: restored.error });
            },
          }
        : undefined,
    });
  };

  const updateShortlist = (domain: string, patch: Partial<Pick<ShortlistEntry, "note" | "contacted">>) => {
    const result = shortlist.update(domain, patch);
    if (!result.ok) {
      toast.error(patch.note !== undefined ? "Заметка не сохранена" : "Отметка не сохранена", { description: result.error });
    }
    return result;
  };

  const rfq = (profile: SupplierProfile, query: SearchQuery) => (
    <RfqDialog profile={profile} defaults={{ product: query.category, deliveryCity: query.region }} />
  );
  const actions = (profile: SupplierProfile, query: SearchQuery) => (
    <>
      <ShortlistButton active={shortlist.has(profile.domain)} onToggle={() => toggleShortlist(profile, query)} />
      {rfq(profile, query)}
    </>
  );

  return (
    <Tabs defaultValue="search">
      <TabsList>
        <TabsTrigger value="search">Поиск</TabsTrigger>
        <TabsTrigger value="shortlist">
          Шортлист{shortlist.entries.length > 0 && <span className="tabular-nums"> ({shortlist.entries.length})</span>}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="search" keepMounted className="mt-4">
        <SearchSection renderActions={actions} />
      </TabsContent>
      <TabsContent value="shortlist" keepMounted className="mt-4">
        <ShortlistPanel entries={shortlist.entries} onRemove={removeFromShortlist} onUpdate={updateShortlist} renderActions={rfq} />
      </TabsContent>
    </Tabs>
  );
}
