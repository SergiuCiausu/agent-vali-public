import { cn } from "../cn";

/**
 * A pipeline stage with its position, e.g. "Comandă furnizor · 7/10".
 * Square corners and neutral on purpose: pills mean status, and 11 stages
 * can't each own a colour.
 */
export function StageLabel({
  name,
  position,
  total,
  className,
}: {
  name: string;
  position?: number;
  total?: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-ink-50)] px-2 py-0.5 text-xs font-medium text-[var(--color-ink-900)]",
        className,
      )}
    >
      <span className="truncate">{name}</span>
      {position !== undefined && total !== undefined && (
        <span className="shrink-0 font-mono text-[var(--color-ink-500)]">
          · {position}/{total}
        </span>
      )}
    </span>
  );
}
