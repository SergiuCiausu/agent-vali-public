import { useState } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@agent-vali/ui";
import { useI18n, type Bi } from "../../i18n";
import { href } from "../../router";
import type { WorkRow } from "../../data/azi";
import { shortDay } from "./dates";

/** How long an opportunity has waited in its stage. */
function since(days: number): Bi {
  if (days <= 0) return { en: "since today", ro: "de azi" };
  if (days === 1) return { en: "since yesterday", ro: "de ieri" };
  return { en: `for ${days} days`, ro: `de ${days} zile` };
}

/**
 * One place of Azi: an opportunity per row, with what waits on it. The row opens
 * the opportunity; an unread new need shows a dot until it is opened.
 */
export function WorkSection({
  id,
  title,
  icon: Icon,
  rows,
  folded,
  tone = "plain",
}: {
  id: string;
  title: string;
  icon: LucideIcon;
  rows: WorkRow[];
  folded?: boolean;
  tone?: "brand" | "plain";
}) {
  if (!rows.length) return null;
  const heading = (
    <>
      <Icon className={cn("size-4", tone === "brand" ? "text-[var(--color-brand-700)]" : "text-[var(--color-brand-600)]")} aria-hidden />
      {title}
      <span className="font-mono text-xs font-normal text-[var(--color-ink-500)]">{rows.length}</span>
    </>
  );
  const list = (
    <ul className="mt-2 flex flex-col divide-y divide-[var(--color-ink-100)]">
      {rows.map((r) => (
        <Row key={r.dealId} r={r} />
      ))}
    </ul>
  );
  const frame = cn("rounded-[var(--radius-lg)] p-4", tone === "brand" ? "bg-[var(--color-brand-50)]" : "bg-[var(--color-surface)] shadow-[var(--shadow-sm)]");
  if (folded) {
    return (
      <details className={cn(frame, "group")}>
        <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-[var(--color-ink-900)] [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-4 text-[var(--color-ink-500)] transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
          {heading}
        </summary>
        {list}
      </details>
    );
  }
  return (
    <section aria-labelledby={id} className={frame}>
      <h2 id={id} className="flex items-center gap-2 text-sm font-semibold text-[var(--color-ink-900)]">
        {heading}
      </h2>
      {list}
    </section>
  );
}

function Row({ r }: { r: WorkRow }) {
  const { t } = useI18n();
  const [unread, setUnread] = useState(!!r.unread);
  return (
    <li>
      <a href={href.deals} onClick={() => setUnread(false)} className="flex min-h-11 items-start gap-3 py-2 text-sm hover:text-[var(--color-brand-700)]">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            {unread && <span className="size-2 shrink-0 self-center rounded-full bg-[var(--color-brand-500)]" aria-label={t({ en: "unread", ro: "necitită" })} />}
            <span className="font-medium break-words text-[var(--color-ink-900)]">{r.client}</span>
            <span className="break-words text-[var(--color-ink-700)]">{t(r.name)}</span>
          </span>
          <span className="mt-0.5 block text-xs text-[var(--color-ink-700)]">{r.lines.map(t).join(" · ")}</span>
        </span>
        <span className="shrink-0 text-right text-xs text-[var(--color-ink-500)]">
          <span className="block">{t(since(r.waitingDays))}</span>
          {r.lateDay && (
            <span className="block text-[var(--color-danger)]">{t({ en: `overdue since ${shortDay(r.lateDay, "en")}`, ro: `restantă din ${shortDay(r.lateDay, "ro")}` })}</span>
          )}
        </span>
      </a>
    </li>
  );
}
