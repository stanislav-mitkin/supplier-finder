"use client";

import { History, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SearchState } from "./use-search-stream";

const TITLE: Record<NonNullable<SearchState["snapshot"]>["reason"], string> = {
  recent: "Сохранённый результат",
  fallback: "Поиск сейчас недоступен — показан сохранённый результат",
  limited: "Лимит поисков исчерпан — показан сохранённый результат",
};

export function SnapshotBanner({
  snapshot,
  onRefresh,
  disabled,
}: {
  snapshot: NonNullable<SearchState["snapshot"]>;
  onRefresh: () => void;
  disabled: boolean;
}) {
  const date = new Date(snapshot.completedAt).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
      <span className="flex items-center gap-2">
        <History className="size-4 shrink-0" aria-hidden />
        {TITLE[snapshot.reason]} от {date}
        {snapshot.source === "seed" && " (демо-пример)"}
      </span>
      {snapshot.reason === "recent" && (
        <Button size="sm" variant="outline" onClick={onRefresh} disabled={disabled}>
          <RefreshCw className="size-4" aria-hidden />
          Обновить
        </Button>
      )}
    </div>
  );
}
