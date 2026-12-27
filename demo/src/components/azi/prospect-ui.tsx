import type { ReactNode } from "react";
import { cn } from "@agent-vali/ui";
import { href } from "../../router";
import type { Lead } from "../../data/pipeline";

/** The prospecting area's card: one border, one radius, a light shadow. */
export const cardClass =
  "rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)]";

type Variant = "primary" | "secondary" | "ghost" | "link";
type Size = "sm" | "md";

const variants: Record<Variant, string> = {
  primary: "bg-[var(--color-brand-600)] text-white hover:bg-[var(--color-brand-700)]",
  secondary: "border border-[var(--color-ink-300)] bg-[var(--color-surface)] text-[var(--color-ink-900)] hover:bg-[var(--color-canvas)]",
  ghost: "text-[var(--color-ink-900)] hover:bg-[var(--color-canvas)]",
  link: "text-[var(--color-brand-700)] underline-offset-2 hover:underline",
};

/** The prospecting area's smaller buttons (h-7 / h-9, small radius). */
export function pBtn(variant: Variant = "secondary", size: Size = "sm", className?: string): string {
  const sz = variant === "link" ? (size === "sm" ? "text-[12px]" : "text-[13px]") : size === "sm" ? "h-7 px-2.5 text-[12px]" : "h-9 px-3.5 text-[13px]";
  return cn(
    "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-sm)] font-medium transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50",
    variants[variant],
    sz,
    className,
  );
}

/** A card's header row: title left, actions right, a rule below. */
export function CardHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-ink-200)] px-4 py-3">
      <h2 className="text-[13.5px] font-semibold text-[var(--color-ink-900)]">{title}</h2>
      {children}
    </div>
  );
}

/** A lead's name, linking to its page. */
export function LeadLink({ lead, className }: { lead: Lead; className?: string }) {
  return (
    <a
      href={href.lead(lead.id)}
      className={cn("min-w-0 truncate font-medium text-[var(--color-ink-900)] underline-offset-2 hover:text-[var(--color-brand-700)] hover:underline", className)}
    >
      {lead.name}
    </a>
  );
}

/** A small tag for a pill tone the shared StatusPill doesn't have (info, brand). */
export function TonePill({ tone, children }: { tone: "info" | "brand"; children: string }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-pill)] px-2 py-0.5 text-xs font-medium",
        "before:size-1.5 before:rounded-full before:bg-current before:content-['']",
        tone === "brand" ? "bg-[var(--color-brand-50)] text-[var(--color-brand-700)]" : "bg-[var(--color-ink-100)] text-[var(--color-ink-700)]",
      )}
    >
      {children}
    </span>
  );
}
