import { useSyncExternalStore } from "react";

/**
 * Starred leads, kept in the browser (the real app stores them per user on the
 * server). Shared by the list, the bulk bar and the lead page.
 */
const KEY = "agent-vali-demo-favorites";
const listeners = new Set<() => void>();

function load(): Set<string> {
  try {
    const raw = localStorage.getItem(KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

let stars = load();

function save(next: Set<string>) {
  stars = next;
  try {
    localStorage.setItem(KEY, JSON.stringify([...next]));
  } catch {
    /* private mode: stars last until reload */
  }
  for (const l of listeners) l();
}

export function setStars(ids: string[], on: boolean) {
  const next = new Set(stars);
  for (const id of ids) {
    if (on) next.add(id);
    else next.delete(id);
  }
  save(next);
}

export const toggleStar = (id: string) => setStars([id], !stars.has(id));

export function useStars(): Set<string> {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => stars,
  );
}
