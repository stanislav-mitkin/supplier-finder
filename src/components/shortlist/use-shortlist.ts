"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { SupplierProfile } from "@/lib/profile/types";
import {
  addEntry,
  parseShortlist,
  removeEntry,
  SHORTLIST_KEY,
  updateEntry,
  type ShortlistEntry,
} from "@/lib/shortlist/store";

// Same-tab updates are broadcast with a custom event; other tabs get "storage".
const LOCAL_EVENT = "supplier-finder:shortlist-changed";
const EMPTY: ShortlistEntry[] = [];

let cachedRaw: string | null = null;
let cachedEntries: ShortlistEntry[] = EMPTY;

function getSnapshot(): ShortlistEntry[] {
  const raw = window.localStorage.getItem(SHORTLIST_KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedEntries = parseShortlist(raw);
  }
  return cachedEntries;
}

function subscribe(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === SHORTLIST_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(LOCAL_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(LOCAL_EVENT, onChange);
  };
}

function commit(next: ShortlistEntry[]) {
  try {
    window.localStorage.setItem(SHORTLIST_KEY, JSON.stringify(next));
  } catch {
    // Storage full or disabled (private mode): the change is kept in memory only.
    cachedRaw = JSON.stringify(next);
    cachedEntries = next;
  }
  window.dispatchEvent(new Event(LOCAL_EVENT));
}

export function useShortlist() {
  const entries = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);

  const add = useCallback((profile: SupplierProfile, query: ShortlistEntry["query"]) => commit(addEntry(getSnapshot(), profile, query)), []);
  const remove = useCallback((domain: string) => commit(removeEntry(getSnapshot(), domain)), []);
  const update = useCallback(
    (domain: string, patch: Partial<Pick<ShortlistEntry, "note" | "contacted">>) => commit(updateEntry(getSnapshot(), domain, patch)),
    [],
  );
  const has = useCallback((domain: string) => entries.some((e) => e.profile.domain === domain), [entries]);

  return { entries, add, remove, update, has };
}
