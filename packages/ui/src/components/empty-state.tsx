import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] p-10 text-center shadow-[var(--shadow-sm)]">
      <div className="mx-auto grid size-12 place-items-center rounded-full bg-[var(--color-brand-50)] text-[var(--color-brand-600)]">
        <Icon size={22} aria-hidden />
      </div>
      <h2 className="mt-4 text-base font-semibold text-[var(--color-ink-900)]">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-[var(--color-ink-500)]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
