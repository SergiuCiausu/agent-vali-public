/**
 * "X of Y done" ring plus the sentence it stands for, e.g. 3/5 comenzi plasate.
 * The label is mandatory so the figure never relies on the ring alone.
 */
export function ProgressPill({ done, total, label }: { done: number; total: number; label: string }) {
  const pct = total > 0 ? Math.round((Math.min(done, total) / total) * 100) : 0;
  return (
    <span className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-xs font-medium text-[var(--color-ink-900)]">
      <span
        aria-hidden
        className="relative grid size-5 place-items-center rounded-full"
        style={{
          background: `conic-gradient(var(--color-brand-500) ${pct}%, var(--color-ink-200) ${pct}% 100%)`,
        }}
      >
        <span className="size-3.5 rounded-full bg-[var(--color-surface)]" />
      </span>
      <span>
        <span className="font-mono">
          {done}/{total}
        </span>{" "}
        {label}
      </span>
    </span>
  );
}
