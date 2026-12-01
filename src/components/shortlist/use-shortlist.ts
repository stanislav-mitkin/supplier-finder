"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { SupplierProfile } from "@/lib/profile/types";
import {
  addEntry,
  parseShortlist,
  removeEntry,
  saveShortlist,
  SHORTLIST_KEY,
  updateEntry,
  type ShortlistEntry,
  type ShortlistResult,
} from "@/lib/shortlist/store";

export type { ShortlistResult };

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

function commit(next: ShortlistEntry[], expectDomain?: string): ShortlistResult {
  const result = saveShortlist(window.localStorage, next, expectDomain);
  window.dispatchEvent(new Event(LOCAL_EVENT));
  return result;
}

export function useShortlist() {
  const entries = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);

  const add = useCallback(
    (profile: SupplierProfile, query: ShortlistEntry["query"]) => commit(addEntry(getSnapshot(), profile, query), profile.domain),
    [],
  );
  /** Puts a removed entry back as it was (undo). */
  const restore = useCallback(
    (entry: ShortlistEntry) => commit([entry, ...removeEntry(getSnapshot(), entry.profile.domain)], entry.profile.domain),
    [],
  );
  const remove = useCallback((domain: string) => commit(removeEntry(getSnapshot(), domain)), []);
  const update = useCallback(
    (domain: string, patch: Partial<Pick<ShortlistEntry, "note" | "contacted">>) => commit(updateEntry(getSnapshot(), domain, patch), domain),
    [],
  );
  const has = useCallback((domain: string) => entries.some((e) => e.profile.domain === domain), [entries]);

  return { entries, add, restore, remove, update, has };
}
