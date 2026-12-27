"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef } from "react";

/** A confirmation on screen, as the always-listening mode answers it (docs/voice-control-plan.md). */
export type VoicePopup = {
  /** In the order shown: "prima", "a doua". `guarded`: a yes needs "da, Vali". */
  items: Array<{ id: string; guarded: boolean; open: boolean }>;
  /** Read aloud when it opens; `details` on "citește". */
  say: string;
  details: string;
  decide(decisions: Array<{ id: string; approve: boolean }>): void;
  close(): void;
};

/** Given by a host that listens (the web app); null elsewhere, where popups take clicks only. */
export type VoicePopups = { on: boolean; note: string | null; /** What to say, e.g. „da” sau „nu”. */ hint(items: VoicePopup["items"]): string; add(get: () => VoicePopup): () => void };
export const VoicePopupContext = createContext<VoicePopups | null>(null);

/** Lets a popup be answered by voice while it is on screen. Returns what to show in it, or null when nobody listens. */
export function useVoicePopup(popup: VoicePopup): string | null {
  const voice = useContext(VoicePopupContext);
  const latest = useRef(popup);
  useLayoutEffect(() => {
    latest.current = popup;
  });
  const add = voice?.add;
  useEffect(() => add?.(() => latest.current), [add]);
  return voice?.on ? (voice.note ?? voice.hint(popup.items)) : null;
}
