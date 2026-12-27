import type { ReactNode } from "react";

/**
 * Page header: eyebrow, then title, then meta. The eyebrow is a node so a
 * Next app can pass a <Link> and the extension a plain label.
 */
export function SectionHeader({
  eyebrow,
  title,
  meta,
  actions,
}: {
  eyebrow?: ReactNode;
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && (
          <div className="font-mono text-xs uppercase tracking-wider text-[var(--color-ink-500)]">{eyebrow}</div>
        )}
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--color-ink-900)]">{title}</h1>
        {meta && <div className="mt-1 text-sm text-[var(--color-ink-500)]">{meta}</div>}
      </div>
      {actions && <div className="flex max-w-full shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
