import { cn } from "../cn";

export type StatusTone = "neutral" | "ok" | "warn" | "danger";

const tones: Record<StatusTone, string> = {
  neutral: "border-[var(--color-ink-200)] bg-[var(--color-surface)] text-[var(--color-ink-900)]",
  ok: "border-transparent bg-[var(--color-ok-tint)] text-[var(--color-ok)]",
  warn: "border-transparent bg-[var(--color-warn-tint)] text-[var(--color-warn)]",
  danger: "border-transparent bg-[var(--color-danger-tint)] text-[var(--color-danger)]",
};

/**
 * What the app is waiting on. The pill shape is reserved for status, and the
 * word is mandatory: the dot and tint are decoration (Status-Says-Its-Name).
 */
export function StatusPill({
  tone = "neutral",
  children,
  className,
}: {
  tone?: StatusTone;
  children: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-pill)] border px-2 py-0.5 text-xs font-medium",
        "before:size-1.5 before:rounded-full before:bg-current before:content-['']",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
