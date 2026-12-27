import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "@agent-vali/ui";
import { useI18n } from "../../i18n";

export interface FilterOption {
  value: string;
  label: ReactNode;
  /** Plain text for the in-panel search (defaults to `value`). */
  text?: string;
  count?: number;
}

const PANEL_W = 280;
const GUTTER = 8;

/**
 * Trigger button (label, count badge, chevron) and an anchored checkbox or
 * radio panel, as on the real /leads filter row. The panel is fixed so the
 * sideways-scrolling row doesn't clip it.
 */
export function FilterDropdown({
  label,
  mode,
  options,
  selected,
  onChange,
  valueLabel,
  clearable = true,
  emptyText,
  align = "start",
}: {
  label: string;
  mode: "multi" | "single";
  options: FilterOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  valueLabel?: string;
  clearable?: boolean;
  emptyText?: string;
  align?: "start" | "end";
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState<{ top: number; left: number; maxH: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const count = selected.length;
  const active = count > 0;
  const showSearch = options.length > 8;

  const place = useCallback(() => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const vw = window.innerWidth;
    const w = Math.min(PANEL_W, vw - GUTTER * 2);
    const want = align === "end" ? r.right - w : r.left;
    const left = Math.max(GUTTER, Math.min(want, vw - w - GUTTER));
    const top = r.bottom + 4;
    setPos({ top, left, maxH: Math.max(160, window.innerHeight - top - GUTTER) });
  }, [align]);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    setQuery("");
    if (refocus) btn.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!panel.current?.contains(target) && !btn.current?.contains(target)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      }
    };
    const onOther = (e: Event) => {
      if ((e as CustomEvent).detail !== id) close(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("demo-filter:open", onOther);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("input")?.focus());
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("demo-filter:open", onOther);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, id, close, place]);

  const toggleOpen = () => {
    if (!open) window.dispatchEvent(new CustomEvent("demo-filter:open", { detail: id }));
    setOpen((o) => !o);
  };

  const pick = (value: string) => {
    if (mode === "single") return onChange(value ? [value] : []);
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
  };

  const needle = query.trim().toLowerCase();
  const visible = needle ? options.filter((o) => (o.text ?? o.value).toLowerCase().includes(needle)) : options;

  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={toggleOpen}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border pr-2 pl-3 text-[13px] whitespace-nowrap transition-colors duration-150",
          active && !valueLabel
            ? "border-[var(--color-brand-600)] bg-[var(--color-brand-50)] text-[var(--color-brand-800)]"
            : "border-[var(--color-ink-200)] bg-[var(--color-surface)] text-[var(--color-ink-900)] hover:bg-[var(--color-canvas)]",
          open && "ring-2 ring-[var(--color-brand-200)]",
        )}
      >
        {valueLabel ? (
          <>
            <span className="sm:hidden">{label}</span>
            <span className="hidden sm:inline">
              <span className="text-[var(--color-ink-500)]">{label}:</span> {valueLabel}
            </span>
          </>
        ) : (
          <span>{label}</span>
        )}
        {active && !valueLabel ? (
          <span aria-hidden className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--color-brand-600)] px-1 text-[11px] leading-none font-semibold text-white tabular-nums">
            {count}
          </span>
        ) : null}
        <ChevronDown aria-hidden className={cn("size-4 text-[var(--color-ink-500)] transition-transform duration-150", open && "rotate-180")} />
      </button>

      {open && pos ? (
        <div
          ref={panel}
          role="dialog"
          aria-label={label}
          style={{ position: "fixed", top: pos.top, left: pos.left, width: Math.min(PANEL_W, window.innerWidth - GUTTER * 2), maxHeight: Math.min(420, pos.maxH) }}
          className="z-50 flex flex-col rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] shadow-[var(--shadow-md)]"
        >
          {showSearch ? (
            <div className="border-b border-[var(--color-ink-200)] p-2">
              <label className="relative block">
                <span className="sr-only">{t({ en: `Search in ${label}`, ro: `Caută în ${label}` })}</span>
                <Search aria-hidden className="absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-[var(--color-ink-500)]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t({ en: `Search ${label.toLowerCase()}`, ro: `Caută în ${label.toLowerCase()}` })}
                  className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] pr-2 pl-7 text-[13px] focus:border-[var(--color-brand-700)] focus:outline-hidden"
                />
              </label>
            </div>
          ) : null}
          <div role="listbox" aria-multiselectable={mode === "multi"} className="max-h-[320px] flex-1 overflow-y-auto py-1">
            {visible.length === 0 ? (
              <div className="px-3 py-2.5 text-[12px] text-[var(--color-ink-500)]">
                {options.length === 0 ? emptyText ?? t({ en: "No options", ro: "Nicio opțiune" }) : t({ en: "No match", ro: "Nicio potrivire" })}
              </div>
            ) : (
              visible.map((o) => {
                const on = selected.includes(o.value) || (mode === "single" && !o.value && selected.length === 0);
                return (
                  <label
                    key={o.value || "__any"}
                    role="option"
                    aria-selected={on}
                    className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-[13px] text-[var(--color-ink-900)] hover:bg-[var(--color-canvas)] has-[:focus-visible]:bg-[var(--color-canvas)]"
                  >
                    <input type={mode === "multi" ? "checkbox" : "radio"} name={mode === "single" ? id : undefined} checked={on} onChange={() => pick(o.value)} className="peer sr-only" />
                    <span
                      aria-hidden
                      className={cn(
                        "inline-flex size-4 shrink-0 items-center justify-center border transition-colors duration-100",
                        mode === "multi" ? "rounded-[4px]" : "rounded-full",
                        on ? "border-[var(--color-brand-600)] bg-[var(--color-brand-600)] text-white" : "border-[var(--color-ink-300)] bg-[var(--color-surface)]",
                        "peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--color-brand-300)]",
                      )}
                    >
                      {on ? mode === "multi" ? <Check className="size-3" strokeWidth={3} /> : <span className="size-1.5 rounded-full bg-white" /> : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.count != null ? <span className="text-[12px] text-[var(--color-ink-500)] tabular-nums">{o.count}</span> : null}
                  </label>
                );
              })
            )}
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-[var(--color-ink-200)] px-2 py-1.5">
            {clearable ? (
              <button
                type="button"
                disabled={!active}
                onClick={() => onChange([])}
                className="h-7 cursor-pointer rounded-[var(--radius-sm)] px-2 text-[12px] text-[var(--color-brand-700)] hover:bg-[var(--color-canvas)] disabled:pointer-events-none disabled:opacity-40"
              >
                {t({ en: "Clear", ro: "Golește" })}
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => close()}
              className="h-7 cursor-pointer rounded-[var(--radius-sm)] bg-[var(--color-brand-600)] px-3 text-[12px] font-medium text-white hover:bg-[var(--color-brand-700)]"
            >
              {t({ en: "Done", ro: "Gata" })}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
