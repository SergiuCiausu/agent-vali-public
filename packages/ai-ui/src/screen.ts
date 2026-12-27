import { useEffect, useSyncExternalStore } from "react";
import { hasScreen, type ScreenContext } from "@agent-vali/core/screen_context";

/**
 * What's on screen, for the chat (docs/commander-plan.md step 6). A page that
 * matters (the /leads list, a lead) publishes it with usePublishScreen; the chat
 * reads it when it sends a message. It outlives the page on purpose: going from a
 * lead to the chat page keeps "firma asta" meaning that lead. The host app drops
 * it when the user goes anywhere else (forgetScreenUnless). Module state: one per
 * browser tab, nothing published in the extension.
 */
export type ScreenEntry = { path: string; screen: ScreenContext };

let current: ScreenEntry | null = null;
const listeners = new Set<() => void>();

function set(next: ScreenEntry | null) {
  if (next === current) return;
  current = next;
  for (const l of listeners) l();
}

/** Sets what's on screen (null: nothing). */
export function publishScreen(entry: ScreenEntry | null) {
  set(entry && hasScreen(entry.screen) ? entry : null);
}

/** What goes with the next message. */
export function currentScreen(): ScreenContext | null {
  return current?.screen ?? null;
}

/** Drops it unless the user is still on its page or on one of the chat pages. */
export function forgetScreenUnless(path: string, chatPaths: readonly string[]) {
  if (current && current.path !== path && !chatPaths.includes(path)) set(null);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The entry, kept up to date (the chat's chip). */
export function useScreen(): ScreenEntry | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}

/** For a page: publishes `screen` while it is shown and whenever it changes. */
export function usePublishScreen(path: string, screen: ScreenContext) {
  const key = JSON.stringify(screen);
  useEffect(() => {
    publishScreen({ path, screen: JSON.parse(key) as ScreenContext });
  }, [path, key]);
}
