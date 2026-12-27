import type { ReactNode } from "react";
import { cn } from "@agent-vali/ui";

/** A white card with an optional header row. */
export function Panel({
  title,
  meta,
  action,
  children,
  className,
  bodyClassName,
}: {
  title?: string;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("min-w-0 rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)]", className)}>
      {title && (
        <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-[var(--color-ink-100)] px-4 py-3">
          <h2 className="text-sm font-semibold text-[var(--color-ink-900)]">{title}</h2>
          <div className="flex items-center gap-3 text-xs text-[var(--color-ink-500)]">
            {meta}
            {action}
          </div>
        </header>
      )}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function Kpi({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] px-4 py-3 shadow-[var(--shadow-sm)]">
      <div className="text-xs text-[var(--color-ink-500)]">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold tracking-tight text-[var(--color-ink-900)]">{value}</div>
      {note && <div className="mt-0.5 text-xs text-[var(--color-ink-500)]">{note}</div>}
    </div>
  );
}

/** Horizontal bar with a label and a value on the right. */
export function BarRow({ label, value, ratio, color, sub }: { label: string; value: string; ratio: number; color?: string; sub?: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-[var(--color-ink-700)]">{label}</span>
        <span className="tabular shrink-0 font-medium text-[var(--color-ink-900)]">{value}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--color-ink-100)]" aria-hidden>
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%`, background: color ?? "var(--color-brand-500)" }}
        />
      </div>
      {sub && <div className="mt-1 text-xs text-[var(--color-ink-500)]">{sub}</div>}
    </div>
  );
}

export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { key: K; label: string; count?: number }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--color-ink-200)] px-1">
      {tabs.map((t) => {
        const on = t.key === value;
        return (
          <button
            key={t.key}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.key)}
            className={cn(
              "-mb-px flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm transition-colors",
              on
                ? "border-[var(--color-brand-500)] font-medium text-[var(--color-ink-900)]"
                : "border-transparent text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]",
            )}
          >
            {t.label}
            {t.count != null && <span className="tabular text-xs text-[var(--color-ink-400)]">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Score({ value, size = "md" }: { value: number; size?: "md" | "lg" }) {
  const r = size === "lg" ? 30 : 15;
  const sw = size === "lg" ? 6 : 3.5;
  const c = 2 * Math.PI * r;
  const ratio = Math.min(1, value / 100);
  const box = (r + sw) * 2;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: box, height: box }}>
      <svg width={box} height={box} viewBox={`0 0 ${box} ${box}`} aria-hidden className="-rotate-90">
        <circle cx={box / 2} cy={box / 2} r={r} fill="none" stroke="var(--color-ink-100)" strokeWidth={sw} />
        <circle
          cx={box / 2}
          cy={box / 2}
          r={r}
          fill="none"
          stroke={value >= 80 ? "var(--color-brand-500)" : value >= 50 ? "var(--color-brand-300)" : "var(--color-ink-300)"}
          strokeWidth={sw}
          strokeDasharray={`${c * ratio} ${c}`}
          strokeLinecap="round"
        />
      </svg>
      <span className={cn("tabular absolute font-semibold text-[var(--color-ink-900)]", size === "lg" ? "text-lg" : "text-[11px]")}>{value}</span>
    </span>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-[var(--color-ink-500)]">
      {label}
      {children}
    </label>
  );
}

export const selectClass =
  "h-9 w-full min-w-0 rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-2 text-sm text-[var(--color-ink-900)] hover:border-[var(--color-ink-300)]";
