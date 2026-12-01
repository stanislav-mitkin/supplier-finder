"use client";

import { Bookmark, BookmarkCheck, Globe, Mail, Phone, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { SupplierProfile } from "@/lib/profile/types";
import { NOTE_MAX, type ShortlistEntry, type ShortlistResult } from "@/lib/shortlist/store";

export function ShortlistButton({
  active,
  onToggle,
  compact = false,
}: {
  active: boolean;
  onToggle: () => void;
  compact?: boolean;
}) {
  const Icon = active ? BookmarkCheck : Bookmark;
  const label = active ? "Убрать из шортлиста" : "В шортлист";
  return (
    <Button
      type="button"
      size="sm"
      variant={active ? "secondary" : "outline"}
      onClick={onToggle}
      aria-pressed={active}
      aria-label={compact ? label : undefined}
      title={label}
    >
      <Icon className="size-4" aria-hidden />
      {!compact && label}
    </Button>
  );
}

/** Note editor with debounced autosave. */
function NoteField({ initial, onSave }: { initial: string; onSave: (note: string) => ShortlistResult }) {
  const [value, setValue] = useState(initial);
  const [status, setStatus] = useState<"saved" | "saving" | "failed">("saved");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <div className="flex flex-col gap-1">
      <Textarea
        value={value}
        maxLength={NOTE_MAX}
        placeholder="Заметка: о чём договорились, что уточнить…"
        aria-label="Заметка по поставщику"
        onChange={(e) => {
          const next = e.target.value;
          setValue(next);
          setStatus("saving");
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            setStatus(onSave(next).ok ? "saved" : "failed");
          }, 400);
        }}
        className="min-h-20 text-sm"
      />
      <span className={`text-right text-xs ${status === "failed" ? "text-destructive" : "text-muted-foreground"}`} aria-live="polite">
        {status === "saved" ? "сохранено" : status === "saving" ? "сохраняем…" : "не сохранено"} · {value.length}/{NOTE_MAX}
      </span>
    </div>
  );
}

export function ShortlistPanel({
  entries,
  onRemove,
  onUpdate,
  renderActions,
}: {
  entries: ShortlistEntry[];
  onRemove: (domain: string) => void;
  onUpdate: (domain: string, patch: Partial<Pick<ShortlistEntry, "note" | "contacted">>) => ShortlistResult;
  renderActions?: (profile: SupplierProfile, query: ShortlistEntry["query"]) => ReactNode;
}) {
  if (entries.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Шортлист пуст. Добавляйте поставщиков из результатов поиска кнопкой «В шортлист» — они сохранятся в этом браузере.
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {entries.map(({ profile: p, query, addedAt, note, contacted }) => (
        <li key={p.domain} className="grid gap-4 rounded-xl border bg-card p-4 shadow-xs md:grid-cols-[1fr_22rem]">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold">{p.name}</h3>
              {contacted && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-900">связался</span>}
            </div>
            <a href={p.website} target="_blank" rel="noopener noreferrer" className="flex w-fit items-center gap-1 text-sm text-sky-700 hover:underline">
              <Globe className="size-3.5" aria-hidden />{p.domain}
            </a>
            <div className="flex flex-col gap-0.5 text-sm">
              {p.phones.map((ph) => (
                <a key={ph.value} href={`tel:${ph.value}`} className="flex w-fit items-center gap-1.5 hover:underline">
                  <Phone className="size-3.5 text-muted-foreground" aria-hidden />{ph.value}
                </a>
              ))}
              {p.emails.map((em) => (
                <a key={em.value} href={`mailto:${em.value}`} className="flex w-fit items-center gap-1.5 hover:underline">
                  <Mail className="size-3.5 text-muted-foreground" aria-hidden />{em.value}
                </a>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Найден по запросу «{query.category}, {query.region}» · добавлен {new Date(addedAt).toLocaleDateString("ru-RU")}
            </p>
            <div className="mt-auto flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={contacted}
                  onChange={(e) => onUpdate(p.domain, { contacted: e.target.checked })}
                  className="size-4 accent-emerald-600"
                />
                Связался
              </label>
              {renderActions?.(p, query)}
              <Button variant="ghost" size="sm" onClick={() => onRemove(p.domain)}>
                <Trash2 className="size-4" aria-hidden />Убрать
              </Button>
            </div>
          </div>
          <NoteField initial={note} onSave={(n) => onUpdate(p.domain, { note: n })} />
        </li>
      ))}
    </ul>
  );
}
