/**
 * The small building blocks the real lead pages are drawn with (cards, pills,
 * page header, buttons, tabs, empty state, step rail), rewritten for the demo
 * with the same classes so the pages look the same.
 */
import type { ReactNode } from "react";
import { ArrowLeft, Check, Lock, Minus, Play, Star, X } from "lucide-react";
import { cn } from "@agent-vali/ui";
import { roDate, roDateTime } from "@prospect/core/ro_format";
import { useI18n, type Bi, type Lang } from "../../i18n";

// --- classes ----------------------------------------------------------------------

export const cardClass =
  "rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)]";
export const cardHeaderClass =
  "flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-ink-200)] px-4 py-3";
export const eyebrowClass = "text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--color-ink-500)]";
export const sectionTitleClass = "text-[14px] font-semibold text-[var(--color-ink-900)]";
export const hintClass = "text-[12px] text-[var(--color-ink-500)]";
export const selectClass =
  "h-9 rounded-[var(--radius-sm)] border border-[var(--color-ink-300)] bg-[var(--color-surface)] px-2.5 text-[13px] text-[var(--color-ink-900)] focus:outline-hidden focus:border-[var(--color-brand-700)]";

type Variant = "primary" | "secondary" | "ghost" | "link";
type Size = "sm" | "md";
const BTN_BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-sm)] font-medium transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none cursor-pointer";
const BTN_VARIANT: Record<Variant, string> = {
  primary: "bg-[var(--color-brand-600)] text-white hover:bg-[var(--color-brand-700)]",
  secondary: "bg-[var(--color-surface)] text-[var(--color-ink-900)] border border-[var(--color-ink-300)] hover:bg-[var(--color-canvas)]",
  ghost: "text-[var(--color-ink-900)] hover:bg-[var(--color-canvas)]",
  link: "text-[var(--color-brand-700)] underline-offset-2 hover:underline",
};
const BTN_SIZE: Record<Size, string> = { sm: "h-7 px-2.5 text-[12px]", md: "h-9 px-3.5 text-[13px]" };

export function buttonClass(variant: Variant = "secondary", size: Size = "md", className?: string): string {
  return cn(BTN_BASE, BTN_VARIANT[variant], variant === "link" ? (size === "sm" ? "text-[12px]" : "text-[13px]") : BTN_SIZE[size], className);
}

// --- pills ------------------------------------------------------------------------

export type Tone = "ok" | "warn" | "danger" | "info" | "neutral" | "brand";

export const TONE_PILL: Record<Tone, string> = {
  ok: "bg-[var(--color-ok-tint)] text-[var(--color-ok)]",
  warn: "bg-[var(--color-warn-tint)] text-[var(--color-warn)]",
  danger: "bg-[var(--color-danger-tint)] text-[var(--color-danger)]",
  info: "bg-[var(--color-ink-100)] text-[var(--color-ink-700)]",
  neutral: "bg-[var(--color-canvas)] text-[var(--color-ink-700)]",
  brand: "bg-[var(--color-brand-50)] text-[var(--color-brand-700)]",
};
export const TONE_TEXT: Record<Tone, string> = {
  ok: "text-[var(--color-ok)]",
  warn: "text-[var(--color-warn)]",
  danger: "text-[var(--color-danger)]",
  info: "text-[var(--color-ink-700)]",
  neutral: "text-[var(--color-ink-500)]",
  brand: "text-[var(--color-brand-700)]",
};

export function Pill({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap", TONE_PILL[tone], className)}>
      <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: "currentColor" }} />
      {children}
    </span>
  );
}

// --- page parts -------------------------------------------------------------------

export function PageHeader({ title, subtitle, actions, className }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h1 className="text-[22px] leading-tight font-semibold text-[var(--color-ink-900)] md:text-[24px]">{title}</h1>
        {subtitle ? <div className="mt-1 text-[13px] text-[var(--color-ink-500)]">{subtitle}</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} className="inline-flex items-center gap-1.5 text-[12px] text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]">
      <ArrowLeft size={14} aria-hidden /> {children}
    </a>
  );
}

/** The dashed box for an empty list; `compact` is one muted line inside a card. */
export function Empty({ title, description, action, compact = false, className }: { title: string; description?: string; action?: ReactNode; compact?: boolean; className?: string }) {
  if (compact) {
    return (
      <div className={cn("py-3 text-[13px] text-[var(--color-ink-500)]", className)}>
        <span>{title}</span>
        {description ? <span> {description}</span> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    );
  }
  return (
    <div className={cn("rounded-[var(--radius-md)] border border-dashed border-[var(--color-ink-300)] bg-[var(--color-ink-50)] p-6 md:p-8", className)}>
      <div className="text-[15px] font-semibold text-[var(--color-ink-900)]">{title}</div>
      {description ? <div className="mt-1.5 max-w-prose text-[13px] text-[var(--color-ink-500)]">{description}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** Thin progress bar with the percent beside it. */
export function ProgressBar({ pct, className }: { pct: number; className?: string }) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div className="relative h-1.5 w-28 flex-none overflow-hidden rounded-full bg-[var(--color-canvas)]">
        <div className="h-full bg-[var(--color-brand-500)] transition-[width] duration-150" style={{ width: `${clamped}%` }} />
      </div>
      <span className="text-[11px] font-medium text-[var(--color-ink-900)] tabular-nums">{clamped}%</span>
    </div>
  );
}

export function StarButton({ on, onToggle, size = "row" }: { on: boolean; onToggle: () => void; size?: "row" | "header" }) {
  const { t } = useI18n();
  const label = on ? t({ en: "Remove from favorites", ro: "Scoate din favorite" }) : t({ en: "Add to favorites", ro: "Adaugă la favorite" });
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] transition-colors duration-150 md:size-8",
        "text-[var(--color-ink-400)] hover:bg-[var(--color-canvas)] hover:text-[var(--color-warn)]",
        on && "text-[var(--color-warn)]",
        size === "header" && "md:size-9",
      )}
    >
      <Star className={size === "header" ? "size-5" : "size-4"} fill={on ? "currentColor" : "none"} aria-hidden />
    </button>
  );
}

// --- tabs (one URL per tab) -------------------------------------------------------

export interface TabLink {
  id: string;
  label: string;
  href: string;
  count?: number;
  /** Set when the tab can't be opened; the sentence says why. */
  locked?: string | null;
}

export function TabBar({ tabs, active }: { tabs: TabLink[]; active: string }) {
  return (
    <div className="overflow-x-auto border-b border-[var(--color-ink-200)]">
      <div role="tablist" className="flex min-w-max gap-0.5">
        {tabs.map((tab) =>
          tab.locked ? (
            <span
              key={tab.id}
              role="tab"
              aria-selected={false}
              aria-disabled="true"
              title={tab.locked}
              className="inline-flex cursor-not-allowed items-center gap-1.5 border-b-2 border-transparent px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap text-[var(--color-ink-500)] opacity-70"
            >
              <Lock size={11} aria-hidden className="shrink-0" />
              {tab.label}
            </span>
          ) : (
            <a
              key={tab.id}
              role="tab"
              aria-selected={tab.id === active}
              href={tab.href}
              className={cn(
                "inline-block border-b-2 px-3.5 py-2.5 text-[13px] font-medium whitespace-nowrap transition-colors duration-150",
                tab.id === active
                  ? "border-[var(--color-brand-600)] text-[var(--color-ink-900)]"
                  : "border-transparent text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]",
              )}
            >
              {tab.label}
              {tab.count != null ? (
                <span
                  className={cn(
                    "ml-1.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-semibold tabular-nums",
                    tab.id === active ? "bg-[var(--color-brand-100)] text-[var(--color-brand-700)]" : "bg-[var(--color-canvas)] text-[var(--color-ink-700)]",
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
            </a>
          ),
        )}
      </div>
    </div>
  );
}

// --- step rail --------------------------------------------------------------------

export type RailStatus = "done" | "current" | "locked" | "stopped";

export const RAIL_LABEL_CLASS: Record<RailStatus, string> = {
  done: "text-[var(--color-ink-900)]",
  current: "font-semibold text-[var(--color-ink-900)]",
  locked: "text-[var(--color-ink-500)]",
  stopped: "font-semibold text-[var(--color-danger)]",
};

export function StepNode({ status, n }: { status: RailStatus; n: number }) {
  const base = "relative z-[1] flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums";
  if (status === "done") return <span className={cn(base, "bg-[var(--color-brand-600)] text-white")}><Check size={13} strokeWidth={3} aria-hidden /></span>;
  if (status === "current")
    return (
      <span className={cn(base, "border-2 border-[var(--color-brand-600)] bg-[var(--color-surface)] ring-4 ring-[var(--color-brand-100)]")}>
        <span className="size-2 rounded-full bg-[var(--color-brand-600)]" />
      </span>
    );
  if (status === "stopped") return <span className={cn(base, "bg-[var(--color-danger)] text-white")}><X size={13} strokeWidth={3} aria-hidden /></span>;
  return <span className={cn(base, "border border-[var(--color-ink-300)] bg-[var(--color-surface)] text-[var(--color-ink-500)]")}>{n}</span>;
}

export interface RailItem {
  key: string;
  label: ReactNode;
  status: RailStatus;
  sub?: ReactNode;
  href?: string;
}

/** Numbered steps joined by a line, one column per step. */
export function StepRail({ items, className }: { items: RailItem[]; className?: string }) {
  return (
    <ol className={cn("grid", className)} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((it, i) => {
        const inner = (
          <>
            <StepNode status={it.status} n={i + 1} />
            <span className={cn("text-[12px] leading-tight", RAIL_LABEL_CLASS[it.status])}>{it.label}</span>
          </>
        );
        return (
          <li key={it.key} className="relative flex flex-col items-center px-1 text-center">
            {i < items.length - 1 ? (
              <span
                aria-hidden
                className={cn(
                  "absolute top-[11px] right-[calc(-50%+16px)] left-[calc(50%+16px)] h-[2px] rounded-full",
                  it.status === "done" ? "bg-[var(--color-brand-600)]" : "bg-[var(--color-ink-200)]",
                )}
              />
            ) : null}
            {it.href && it.status !== "locked" ? (
              <a href={it.href} className="flex flex-col items-center gap-1.5 rounded-[var(--radius-sm)] hover:[&>span:last-child]:text-[var(--color-brand-700)] hover:[&>span:last-child]:underline">
                {inner}
              </a>
            ) : (
              <span className="flex flex-col items-center gap-1.5">{inner}</span>
            )}
            {it.sub ? <div className="mt-1 grid justify-items-center gap-0.5">{it.sub}</div> : null}
          </li>
        );
      })}
    </ol>
  );
}

// --- script buttons ---------------------------------------------------------------

export type Cost = "free" | "credits" | "ai" | "search";
const COST: Record<Exclude<Cost, "free">, { label: Bi; tone: Tone }> = {
  credits: { label: { en: "credits", ro: "credite" }, tone: "warn" },
  ai: { label: { en: "Claude", ro: "Claude" }, tone: "brand" },
  search: { label: { en: "search", ro: "căutare" }, tone: "info" },
};

export function CostTag({ cost }: { cost: Cost }) {
  const { t } = useI18n();
  if (cost === "free") return null;
  return <span className={cn("text-[11px] font-normal", TONE_TEXT[COST[cost].tone])}>· {t(COST[cost].label)}</span>;
}

export interface DemoAction {
  label: string;
  cost: Cost;
  note?: string;
  blocked?: string | null;
}

/**
 * The "fill this tab" bar: one button per script. The demo has no runner, so a
 * click says what the script would do instead of starting it.
 */
export function ActionBar({ actions, onRun, status }: { actions: DemoAction[]; onRun: (a: DemoAction) => void; status?: string | null }) {
  const btn = "inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors duration-150";
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {actions.map((a) =>
          a.blocked ? (
            <span key={a.label} aria-disabled="true" title={a.blocked} className={cn(btn, "cursor-not-allowed border-[var(--color-ink-200)] bg-[var(--color-ink-50)] text-[var(--color-ink-500)]")}>
              <Play size={12} aria-hidden className="shrink-0" />
              {a.label}
              <CostTag cost={a.cost} />
            </span>
          ) : (
            <button
              key={a.label}
              type="button"
              onClick={() => onRun(a)}
              className={cn(btn, "cursor-pointer border-[var(--color-ink-300)] bg-[var(--color-surface)] text-[var(--color-ink-900)] hover:border-[var(--color-brand-600)] hover:text-[var(--color-brand-700)]")}
            >
              <Play size={12} aria-hidden className="shrink-0" />
              {a.label}
              {a.note ? <span className="text-[11px] font-normal text-[var(--color-ink-500)]">· {a.note}</span> : null}
              <CostTag cost={a.cost} />
            </button>
          ),
        )}
      </div>
      {actions.filter((a) => a.blocked).map((a) => (
        <p key={a.label} className="text-[12px] text-[var(--color-ink-500)]">
          <span className="font-medium text-[var(--color-ink-700)]">{a.label}:</span> {a.blocked}
        </p>
      ))}
      {status ? (
        <p role="status" className="flex flex-wrap items-center gap-2 text-[12.5px] text-[var(--color-ink-700)]">
          <Minus size={12} aria-hidden className="text-[var(--color-ink-400)]" />
          {status}
        </p>
      ) : null}
    </div>
  );
}

// --- dates ------------------------------------------------------------------------

const DAY = 86_400_000;
const EN_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const EN_DATETIME = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** A moment `days` days and some hours ago, so the demo always looks recent. */
export function ago(days: number, hour = 10, minute = 0): Date {
  const d = new Date(Date.now() - days * DAY);
  d.setHours(hour, minute, 0, 0);
  return d;
}
export const fmtDate = (d: Date, lang: Lang) => (lang === "ro" ? roDate(d) : EN_DATE.format(d));
export const fmtDateTime = (d: Date, lang: Lang) => (lang === "ro" ? roDateTime(d) : EN_DATETIME.format(d));
