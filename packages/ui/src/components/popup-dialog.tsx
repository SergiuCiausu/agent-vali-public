"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Mic, X } from "lucide-react";
import { cn } from "../cn";

type Props = {
  title: string;
  /** Esc, the X and a click on the darkened app. Never called while `busy`. */
  onClose: () => void;
  /** Its action is running: the popup can't be closed until it ends. */
  busy?: boolean;
  wide?: boolean;
  /** What to say to answer it, while the app listens (docs/voice-control-plan.md). */
  voiceHint?: string | null;
  children?: ReactNode;
  /** The buttons, always in view under the content. */
  footer: ReactNode;
};

/**
 * A question over the darkened app, on the native <dialog>: it opens when
 * mounted, and nothing behind it can be used. Focus starts on the title, so a
 * stray Enter or Space never answers.
 */
export function PopupDialog({ title, onClose, busy = false, wide = false, voiceHint, children, footer }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The press began on the backdrop: selecting text and letting go outside doesn't close. */
  const pressedOutside = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    heading.current?.focus();
    return () => d?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={titleId}
      // React passes these up to a popup this one opened from, which would close too.
      onCancel={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClose={(e) => {
        e.stopPropagation();
        // The browser can close it past onCancel (a second Esc).
        if (busy) ref.current?.showModal();
        else onClose();
      }}
      // The page's own shortcuts (Space talks, Esc closes the extension's panel) stay out of it.
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        pressedOutside.current = e.target === ref.current;
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === ref.current && pressedOutside.current && !busy) onClose();
      }}
      className={cn(
        "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-0 text-left text-[var(--color-ink-900)] shadow-[var(--shadow-lg)] backdrop:bg-[var(--color-overlay)]",
        "transition-opacity duration-150 starting:open:opacity-0 backdrop:transition-opacity backdrop:duration-150 starting:open:backdrop:opacity-0",
        wide ? "max-w-2xl" : "max-w-md",
      )}
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-5 pb-3">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="min-w-0 text-base font-semibold break-words text-[var(--color-ink-900)] outline-none">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Închide"
            title="Închide"
            className="-mt-1 -mr-2 grid size-9 shrink-0 cursor-pointer place-items-center rounded-[var(--radius-sm)] text-[var(--color-ink-500)] hover:bg-[var(--color-ink-100)] disabled:opacity-50"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 pb-4 text-sm text-[var(--color-ink-700)] empty:hidden">{children}</div>
        {voiceHint && (
          <p role="status" className="flex shrink-0 items-start gap-2 px-5 pb-3 text-sm text-[var(--color-brand-700)]">
            <Mic className="mt-0.5 size-4 shrink-0" aria-hidden />
            {voiceHint}
          </p>
        )}
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-[var(--color-ink-100)] px-5 py-4">{footer}</div>
      </div>
    </dialog>
  );
}
