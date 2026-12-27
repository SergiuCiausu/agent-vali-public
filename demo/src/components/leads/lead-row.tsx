/**
 * How a lead is drawn on /leads and in lists: name, meta line, figures,
 * progress and stage, the same layout as the real LeadRow.
 */
import type { ReactNode } from "react";
import { AlarmClock } from "lucide-react";
import { cn } from "@agent-vali/ui";
import { CAEN_DIVISIONS } from "@prospect/core/caen";
import { LEAD_STAGE, ICP_TIER, LEAD_SOURCE } from "@prospect/core/vocab/lead";
import { placeText, roCount } from "@prospect/core/ro_format";
import { useI18n, type Lang } from "../../i18n";
import { money, num, pct } from "../../format";
import { CAEN_GROUPS, type LeadSource } from "../../data/mock";
import type { Lead, Stage } from "../../data/pipeline";
import { tierLabel } from "../../labels";
import { Pill, ProgressBar, StarButton, TONE_TEXT, type Tone } from "./kit";
import { toggleStar } from "./favorites";

// --- stage ------------------------------------------------------------------------

const STAGE_EN: Record<Stage, string> = {
  rejected: "Rejected",
  discovered: "Discovered",
  qualified: "Qualified",
  contacts_found: "Contacts found",
};
export const stageText = (s: Stage, lang: Lang) => (lang === "ro" ? LEAD_STAGE.label(s) : STAGE_EN[s]);
export const stageToneOf = (s: Stage): Tone => LEAD_STAGE.tone(s);

/** Pipeline progress, in the order the real state machine uses (10 stages, discovered = 0). */
const PROGRESS_ORDER: Stage[] = ["discovered", "qualified", "contacts_found"];
export const progressPct = (s: Stage) => {
  const i = PROGRESS_ORDER.indexOf(s);
  return i < 0 ? 0 : Math.round((i / 9) * 100);
};

export function StagePill({ stage, className }: { stage: Stage; className?: string }) {
  const { lang } = useI18n();
  return <Pill tone={stageToneOf(stage)} className={className}>{stageText(stage, lang)}</Pill>;
}

export function TierPill({ lead }: { lead: Lead }) {
  const { lang } = useI18n();
  if (lead.score.rejected) return null;
  return <Pill tone={ICP_TIER.tone(lead.score.tier)}>{`${tierLabel(lead.score.tier, lang)} · ${lead.score.score} p`}</Pill>;
}

// --- source -----------------------------------------------------------------------

const SOURCE_KEY: Record<LeadSource, "mfp" | "anaf_direct" | "listafirme"> = { mfp: "mfp", anaf: "anaf_direct", listafirme: "listafirme" };
const SOURCE_EN: Record<LeadSource, string> = { mfp: "MFP discovery", anaf: "List of tax IDs", listafirme: "Company registry" };
export const sourceText = (s: LeadSource, lang: Lang) => (lang === "ro" ? LEAD_SOURCE.label(SOURCE_KEY[s]) : SOURCE_EN[s]);

// --- meta line --------------------------------------------------------------------

export function activityText(l: Lead, lang: Lang, long = false): string | null {
  if (lang === "ro") {
    const name = CAEN_DIVISIONS[l.caen.slice(0, 2)];
    return long ? (name ? `${l.caen} · ${name}` : l.caen) : name ?? null;
  }
  const g = CAEN_GROUPS.find((x) => x.key === l.caenGroup);
  return long ? `${l.caen} · ${g?.name_en ?? ""}` : g?.name_en ?? null;
}

export function employeesText(n: number, lang: Lang, long = false): string {
  if (lang === "ro") return long ? roCount(n, "angajat", "angajați") : `${num(n, lang)} ang.`;
  return long ? `${num(n, lang)} employees` : `${num(n, lang)} empl.`;
}

export function contactsText(n: number, lang: Lang): string | null {
  if (n === 0) return null;
  if (lang === "ro") return roCount(n, "contact", "contacte");
  return n === 1 ? "1 contact" : `${n} contacts`;
}

/** "Cluj, CJ · Produse alimentare · 120 ang. · 2 contacte" */
export function leadMeta(l: Lead, lang: Lang): string {
  return [placeText({ city: l.city, county: l.county, country: "RO" }), activityText(l, lang), employeesText(l.employees, lang), contactsText(l.contacts.length, lang)]
    .filter(Boolean)
    .join(" · ");
}

// --- figures ----------------------------------------------------------------------

/** Net margin at or above this is green; 0 up to it is yellow (the real profit_tone rule). */
export const HEALTHY_MARGIN = 0.05;
type ProfitTone = "ok" | "warn" | "danger";
export function profitTone(profit: number, revenue: number): ProfitTone {
  if (profit < 0) return "danger";
  if (revenue <= 0) return profit > 0 ? "ok" : "warn";
  return profit / revenue >= HEALTHY_MARGIN ? "ok" : "warn";
}
const DOT: Record<ProfitTone, string> = { ok: "bg-[var(--color-ok)]", warn: "bg-[var(--color-warn)]", danger: "bg-[var(--color-danger)]" };
const Dot = ({ tone }: { tone: ProfitTone }) => <span aria-hidden className={cn("inline-block size-1.5 shrink-0 rounded-full", DOT[tone])} />;
const Label = ({ children }: { children: string }) => <span className="mr-1.5 text-[11px] font-normal text-[var(--color-ink-500)]">{children}</span>;

/** Turnover and net profit, profit coloured by net margin with the margin under it. */
export function LeadFigures({ revenue, profit, variant }: { revenue: number; profit: number; variant: "stack" | "inline" }) {
  const { t, lang } = useI18n();
  const tone = profitTone(profit, revenue);
  const margin = revenue > 0 ? profit / revenue : null;
  const rev = (
    <div className="text-[15px] font-semibold whitespace-nowrap text-[var(--color-ink-900)] tabular-nums">
      <Label>{t({ en: "Rev.", ro: "CA" })}</Label>
      {money(revenue, lang, true)}
    </div>
  );
  const prof = (
    <div className={cn("text-[15px] font-semibold whitespace-nowrap tabular-nums", TONE_TEXT[tone])}>
      <Label>{profit < 0 ? t({ en: "Loss", ro: "Pierdere" }) : t({ en: "Profit", ro: "Profit" })}</Label>
      {money(profit, lang, true)}
    </div>
  );
  const marg =
    margin != null ? (
      <div className={cn("flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap tabular-nums", TONE_TEXT[tone])}>
        <Dot tone={tone} />
        <span className="font-normal text-[var(--color-ink-500)]">{t({ en: "Margin", ro: "Marjă" })}</span>
        {pct(margin, lang, 1)}
      </div>
    ) : null;
  return variant === "stack" ? (
    <div className="flex flex-col items-end gap-0.5">
      {rev}
      {prof}
      {marg}
    </div>
  ) : (
    <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
      {rev}
      {prof}
      {marg}
    </div>
  );
}

export function ProfitLegend({ className }: { className?: string }) {
  const { t, lang } = useI18n();
  const th = pct(HEALTHY_MARGIN, lang);
  const items: Array<[ProfitTone, string]> = [
    ["ok", `≥ ${th}`],
    ["warn", `0–${th}`],
    ["danger", t({ en: "loss", ro: "pierdere" })],
  ];
  return (
    <p className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[var(--color-ink-500)]", className)}>
      <span>{t({ en: "Profit coloured by net margin (profit ÷ revenue):", ro: "Profit colorat după marja netă (profit ÷ CA):" })}</span>
      {items.map(([tone, label]) => (
        <span key={tone} className="inline-flex items-center gap-1.5">
          <Dot tone={tone} />
          <span className={TONE_TEXT[tone]}>{label}</span>
        </span>
      ))}
    </p>
  );
}

// --- row --------------------------------------------------------------------------

export function SnoozedMark({ label }: { label: string }) {
  return (
    <span className="ml-2 inline-flex items-center gap-1 align-middle text-[11.5px] font-normal text-[var(--color-warn)]">
      <AlarmClock size={11} aria-hidden /> {label}
    </span>
  );
}

/** One lead as a row linking to its page, with the favorites star before the link. */
export function LeadRow({ lead, href, starred, badges }: { lead: Lead; href: string; starred: boolean; badges?: ReactNode }) {
  const { lang } = useI18n();
  const last = lead.years.at(-1)!;
  return (
    <div className="flex items-center pl-1 transition-colors duration-150">
      <StarButton on={starred} onToggle={() => toggleStar(lead.id)} />
      <a
        href={href}
        className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3.5 pr-5 pl-1 md:grid-cols-[minmax(0,1fr)_170px_160px] lg:grid-cols-[minmax(0,1fr)_170px_200px_160px]"
      >
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2 text-[14px] font-medium text-[var(--color-ink-900)]">
            <span className="truncate">{lead.name}</span>
            {badges}
          </div>
          <div className="mt-0.5 truncate text-[12px] text-[var(--color-ink-500)]">{leadMeta(lead, lang)}</div>
          <div className="md:hidden">
            <LeadFigures variant="inline" revenue={last.turnover} profit={last.profit} />
          </div>
        </div>
        <div className="hidden md:block">
          <LeadFigures variant="stack" revenue={last.turnover} profit={last.profit} />
        </div>
        <div className="hidden lg:block">
          <ProgressBar pct={progressPct(lead.stage)} />
        </div>
        <StagePill stage={lead.stage} className="justify-self-end" />
      </a>
    </div>
  );
}

