import { cn } from "../cn";

export type ProgressSegment = { value: number; color: string; label: string };

/**
 * A thin bar split into parts, e.g. items received / ordered / priced out of
 * all. `label` says the same in words for screen readers and the tooltip, so
 * the colours never carry the meaning alone. Empty parts are left out.
 */
export function SegmentedProgress({
  segments,
  total,
  label,
  className,
}: {
  segments: ProgressSegment[];
  total: number;
  label: string;
  className?: string;
}) {
  const done = segments.reduce((n, s) => n + s.value, 0);
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={Math.min(done, total)}
      title={label}
      className={cn("flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--color-ink-200)]", className)}
    >
      {total > 0 &&
        segments
          .filter((s) => s.value > 0)
          .map((s) => <span key={s.label} className="h-full" style={{ width: `${(s.value / total) * 100}%`, background: s.color }} />)}
    </div>
  );
}
