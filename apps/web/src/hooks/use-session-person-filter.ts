import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { GiftPersonFilter } from "@niftygifty/types";

const PREFIX = "gift-person-filter:";
const listeners = new Set<() => void>();
// Keeps the choice working in a tab whose sessionStorage is blocked or full.
const fallback = new Map<string, string>();

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function read(storageKey: string): string | null {
  try {
    return storage()?.getItem(storageKey) ?? fallback.get(storageKey) ?? null;
  } catch {
    return fallback.get(storageKey) ?? null;
  }
}

function write(storageKey: string, value: string | null) {
  if (value === null) fallback.delete(storageKey);
  else fallback.set(storageKey, value);
  try {
    if (value === null) storage()?.removeItem(storageKey);
    else storage()?.setItem(storageKey, value);
  } catch {
    // The in-memory copy still serves this tab.
  }
  listeners.forEach((listener) => listener());
}

function parse(saved: string | null): GiftPersonFilter {
  if (saved === "none") return "none";
  const id = saved === null ? NaN : Number(saved);
  return Number.isSafeInteger(id) ? id : null;
}

/** The person chip chosen on a gift list, remembered per list for this tab only. */
export function useSessionPersonFilter(listId: number) {
  const storageKey = `${PREFIX}${listId}`;
  const saved = useSyncExternalStore(subscribe, () => read(storageKey), () => null);
  const filter = useMemo(() => parse(saved), [saved]);

  const setFilter = useCallback(
    (next: GiftPersonFilter) => write(storageKey, next === null ? null : String(next)),
    [storageKey]
  );

  return [filter, setFilter] as const;
}
