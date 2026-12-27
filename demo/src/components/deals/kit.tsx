/** Pieces shared by the deal screens: the real app's boxes, form styles, labels and the items bar. */
import { useMemo, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { cn, SegmentedProgress, StageLabel as UiStageLabel } from "@agent-vali/ui";
import { ITEM_STEP_LABEL, ITEM_STEPS, progressByKind, progressSummary, type ItemStep, type KindProgress, type StepCounts } from "@core/item_progress";
import { useI18n, type Bi, type Lang } from "../../i18n";
import { factsMap, stagePosition, STAGE_LABEL, type Deal, type Stage } from "../../data/deals";

/** Shared input styles, as in the real app's components/form.ts. */
export const field =
  "h-10 rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink-900)] focus:border-[var(--color-brand-500)] focus:outline-none disabled:bg-[var(--color-ink-50)] disabled:text-[var(--color-ink-500)]";
export const area =
  "w-full rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink-900)] focus:border-[var(--color-brand-500)] focus:outline-none disabled:bg-[var(--color-ink-50)]";
export const label = "text-xs font-medium text-[var(--color-ink-700)]";

/** Dates and amounts in the chosen language; Romanian matches the app's own formatting. */
export function useFmt() {
  const { lang, t } = useI18n();
  return useMemo(() => {
    const loc = lang === "ro" ? "ro-RO" : "en-GB";
    const dayFmt = new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const shortFmt = new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", timeZone: "UTC" });
    const numFmt = new Intl.NumberFormat(loc, { maximumFractionDigits: 2 });
    const cache = new Map<string, Intl.NumberFormat>();
    const cur = (n: number, c = "RON") => {
      let f = cache.get(c);
      if (!f) {
        f = new Intl.NumberFormat(loc, { style: "currency", currency: c, minimumFractionDigits: 2, maximumFractionDigits: 2 });
        cache.set(c, f);
      }
      return f.format(n);
    };
    const asDate = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`);
    return {
      lang,
      t,
      /** "22 dec. 2026" */
      day: (d: string) => dayFmt.format(asDate(d)),
      /** "22 dec." */
      dayShort: (d: string) => shortFmt.format(asDate(d)),
      /** "22 dec. 2026, 14:05" from "2026-12-22 14:05" */
      at: (s: string) => `${dayFmt.format(asDate(s))}${s.length > 10 ? `, ${s.slice(11, 16)}` : ""}`,
      cur,
      num: (n: number) => numFmt.format(n),
      days: (n: number) => (lang === "ro" ? `${n} ${n === 1 ? "zi" : "zile"}` : `${n} ${n === 1 ? "day" : "days"}`),
    };
  }, [lang, t]);
}
export type Fmt = ReturnType<typeof useFmt>;

/** A section card with a title and actions on the right (the real panels' Box). */
export function Box({ title, actions, children, className }: { title: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-sm)]", className)}>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--color-ink-900)]">{title}</h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function ErrorLine({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="mt-3 flex items-start gap-2 rounded-[var(--radius-md)] bg-[var(--color-danger-tint)] px-3 py-2 text-sm text-[var(--color-danger)]">
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      {text}
    </p>
  );
}

/** A note that something worked, as the real panels show after an action. */
export function DoneLine({ text }: { text: string | null }) {
  return <div aria-live="polite">{text && <p className="mt-3 text-sm text-[var(--color-ok)]">{text}</p>}</div>;
}

export function StageTag({ stage, className }: { stage: Stage; className?: string }) {
  const { t } = useI18n();
  const p = stagePosition(stage);
  return <UiStageLabel name={t(STAGE_LABEL[stage])} position={p?.position} total={p?.total} className={className} />;
}

// ---------------------------------------------------------------- items progress

const STEP_EN: Record<ItemStep, string> = {
  identified: "identified",
  clarifying: "gathering details",
  requested: "asked a supplier",
  priced: "price in",
  offered: "offered to the client",
  ordered: "ordered",
  received: "received",
};
const PLURAL_EN: Record<ItemStep, string> = {
  identified: "not asked",
  clarifying: "gathering details",
  requested: "without a price",
  priced: "not offered",
  offered: "not ordered",
  ordered: "ordered",
  received: "received",
};
export const stepLabel = (s: ItemStep, lang: Lang) => (lang === "ro" ? ITEM_STEP_LABEL[s] : STEP_EN[s]);

function summary(p: Pick<KindProgress, "total" | "counts">, lang: Lang): string {
  if (lang === "ro") return progressSummary(p);
  if (p.total === 0) return "";
  const parts = [`${p.counts.received}/${p.total} ${PLURAL_EN.received}`];
  for (const step of [...ITEM_STEPS].reverse()) {
    if (step === "received" || p.counts[step] === 0) continue;
    parts.push(`${p.counts[step]} ${PLURAL_EN[step]}`);
  }
  return parts.join(" · ");
}

// Further = darker; "identified" is the empty track.
const STEP_COLOR: Record<Exclude<ItemStep, "identified">, string> = {
  received: "var(--color-ok)",
  ordered: "var(--color-brand-600)",
  offered: "var(--color-brand-400)",
  priced: "var(--color-brand-300)",
  requested: "var(--color-brand-200)",
  clarifying: "var(--color-warn)",
};

function segments(counts: StepCounts, lang: Lang) {
  return ITEM_STEPS.filter((s): s is Exclude<ItemStep, "identified"> => s !== "identified")
    .reverse()
    .map((s) => ({ value: counts[s], color: STEP_COLOR[s], label: stepLabel(s, lang) }));
}

const KINDS: Array<{ key: "piece" | "equipment"; label: Bi }> = [
  { key: "piece", label: { en: "Pieces", ro: "Piese" } },
  { key: "equipment", label: { en: "Equipment", ro: "Echipamente" } },
];

export const dealProgress = (d: Deal) => progressByKind(d.items, factsMap(d));

/**
 * Pieces and equipment, each with its own bar (item_progress.ts): pieces
 * usually get through long before the equipment does.
 */
export function ItemProgress({ deal, compact, className }: { deal: Deal; compact?: boolean; className?: string }) {
  const { t, lang } = useI18n();
  const progress = dealProgress(deal);
  const rows = KINDS.filter((k) => progress[k.key].total > 0);
  if (rows.length === 0) return null;
  return (
    <div className={cn("flex flex-col", compact ? "gap-1" : "gap-3", className)}>
      {rows.map((k) => {
        const p = progress[k.key];
        const text = summary(p, lang);
        return (
          <div key={k.key} className={cn("grid items-center gap-x-3", compact ? "grid-cols-[5.5rem_1fr_auto] text-xs" : "grid-cols-[8rem_1fr] gap-y-1 text-sm")}>
            <span className="truncate text-[var(--color-ink-700)]">
              {t(k.label)} <span className="font-mono text-[var(--color-ink-500)]">({p.total})</span>
            </span>
            <SegmentedProgress segments={segments(p.counts, lang)} total={p.total} label={`${t(k.label)}: ${text}`} />
            {compact ? (
              <span className="font-mono text-[var(--color-ink-900)]" title={text}>
                {p.counts.received}/{p.total}
              </span>
            ) : (
              <p className="col-start-2 text-xs text-[var(--color-ink-500)]">
                {text}
                {p.slowest && p.slowest.step !== "received" && p.total > 1 && (
                  <>
                    {t({ en: " · furthest behind: ", ro: " · cel mai în urmă: " })}
                    <span className="text-[var(--color-ink-900)]">{p.slowest.description}</span> ({stepLabel(p.slowest.step, lang)})
                  </>
                )}
              </p>
            )}
          </div>
        );
      })}
      {!compact && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--color-ink-500)]" aria-label={t({ en: "Legend", ro: "Legendă" })}>
          {segments({ identified: 0, clarifying: 0, requested: 0, priced: 0, offered: 0, ordered: 0, received: 0 }, lang).map((s) => (
            <li key={s.label} className="inline-flex items-center gap-1">
              <span aria-hidden className="size-2 rounded-full" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
