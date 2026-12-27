/**
 * Prospecting cards for the demo assistant, in the frame the app's chat cards use
 * (a white section, a small header with a count, rows in cells). The data is made up.
 */
import type { ReactNode } from "react";
import { StatusPill } from "@agent-vali/ui";
import { useI18n, type Bi } from "../i18n";
import { href } from "../router";
import { dollars, pct } from "../format";
import { Score } from "../components/ui";
import { SPENT_TODAY } from "../data/mock";
import { BUDGETS, LEADS, type Lead } from "../data/pipeline";
import { REASON, ROLE, tierLabel, tierTone } from "../labels";

export const linkAction = "inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--color-brand-700)] hover:underline";

/** The chat card's frame: title and count in a small header, an action on the right. */
export function CardFrame({ title, meta, action, children }: { title: string; meta?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-clip rounded-[var(--radius-lg)] border border-[var(--color-ink-100)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)]">
      <header className="flex items-center justify-between gap-2 border-b border-[var(--color-ink-100)] px-3 py-2">
        <h3 title={title} className="min-w-0 truncate text-xs font-semibold text-[var(--color-ink-900)]">
          {title} {meta !== undefined && <span className="font-mono font-normal text-[var(--color-ink-500)]">{meta}</span>}
        </h3>
        {action}
      </header>
      {children}
    </section>
  );
}

function Grid({ cols, head, rows }: { cols: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <div role="table" className="text-sm">
      <div role="row" className="grid gap-3 border-b border-[var(--color-ink-100)] px-3 py-1.5 text-xs text-[var(--color-ink-500)]" style={{ gridTemplateColumns: cols }}>
        {head.map((h) => (
          <span role="columnheader" key={h} className="truncate">
            {h}
          </span>
        ))}
      </div>
      {rows.map((r, i) => (
        <div role="row" key={i} className="grid items-center gap-3 border-b border-[var(--color-ink-100)] px-3 py-2 last:border-0" style={{ gridTemplateColumns: cols }}>
          {r.map((c, j) => (
            <span role="cell" key={j} className="min-w-0 truncate">
              {c}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

const LeadLink = ({ l }: { l: Lead }) => (
  <a href={href.lead(l.id)} className="font-medium text-[var(--color-ink-900)] hover:text-[var(--color-brand-700)] hover:underline">
    {l.name}
  </a>
);

const live = LEADS.filter((l) => !l.score.rejected);

/** The best scored lead with a person to talk to: the one the "people" and "why" answers are about. */
export const topHot = live.find((l) => l.score.tier === "hot" && l.contacts.some((c) => c.kind === "person")) ?? LEADS[0]!;

/** "This week": next step, company, due day. Grouped by channel. */
export function WeekCard() {
  const { t } = useI18n();
  const days: Bi[] = [
    { en: "Mon", ro: "Lun" },
    { en: "Tue", ro: "Mar" },
    { en: "Wed", ro: "Mie" },
    { en: "Thu", ro: "Joi" },
    { en: "Fri", ro: "Vin" },
  ];
  const hot = live.filter((l) => l.stage === "contacts_found").slice(0, 5);
  const steps: Bi[] = [
    { en: "Call the decision maker", ro: "Sună decidentul" },
    { en: "Send the intro email", ro: "Trimite emailul de prezentare" },
    { en: "Follow up on the email", ro: "Revino la email" },
  ];
  return (
    <CardFrame title={t({ en: "This week", ro: "Săptămâna aceasta" })} meta={String(hot.length)} action={<a href={href.leads} className={linkAction}>{t({ en: "All", ro: "Toate" })}</a>}>
      <Grid
        cols="minmax(0,1.3fr) minmax(0,1.4fr) 3rem"
        head={[t({ en: "Next step", ro: "Pasul următor" }), t({ en: "Company", ro: "Firmă" }), t({ en: "Due", ro: "Când" })]}
        rows={hot.map((l, i) => [<span className="text-[var(--color-ink-700)]">{t(steps[i % steps.length]!)}</span>, <LeadLink l={l} />, <span className="tabular text-[var(--color-ink-500)]">{t(days[i % days.length]!)}</span>])}
      />
    </CardFrame>
  );
}

/** Board: three lanes instead of a per-item table. */
export function BoardCard() {
  const { t } = useI18n();
  const lanes: { title: Bi; leads: Lead[] }[] = [
    { title: { en: "Qualified", ro: "Calificate" }, leads: live.filter((l) => l.stage === "qualified") },
    { title: { en: "With contacts", ro: "Cu contacte" }, leads: live.filter((l) => l.stage === "contacts_found" && l.score.tier !== "hot") },
    { title: { en: "Ready (hot)", ro: "Gata (fierbinți)" }, leads: live.filter((l) => l.stage === "contacts_found" && l.score.tier === "hot") },
  ];
  return (
    <CardFrame title={t({ en: "Pipeline board", ro: "Tabla pipeline-ului" })} meta={String(live.length)} action={<a href={href.leads} className={linkAction}>{t({ en: "All", ro: "Toate" })}</a>}>
      <div className="grid gap-2 p-2 sm:grid-cols-3">
        {lanes.map((lane) => (
          <div key={lane.title.en} className="rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] p-2">
            <div className="mb-1.5 flex justify-between text-xs font-medium text-[var(--color-ink-700)]">
              {t(lane.title)} <span className="tabular text-[var(--color-ink-400)]">{lane.leads.length}</span>
            </div>
            <ul className="space-y-1.5">
              {lane.leads.slice(0, 4).map((l) => (
                <li key={l.id} className="flex items-center gap-2 rounded-[4px] bg-[var(--color-surface)] px-2 py-1.5 text-xs shadow-[var(--shadow-sm)]">
                  <Score value={l.score.score} />
                  <a href={href.lead(l.id)} className="min-w-0 truncate font-medium hover:underline">
                    {l.name}
                  </a>
                </li>
              ))}
              {lane.leads.length > 4 && <li className="px-1 text-[11px] text-[var(--color-ink-500)]">+{lane.leads.length - 4}</li>}
            </ul>
          </div>
        ))}
      </div>
    </CardFrame>
  );
}

/** People at one company: person, role, confidence. */
export function PeopleCard({ lead }: { lead: Lead }) {
  const { t, lang } = useI18n();
  const people = lead.contacts.filter((c) => c.kind === "person");
  return (
    <CardFrame title={`${t({ en: "People at", ro: "Persoane la" })} ${lead.name}`} meta={String(people.length)}>
      <Grid
        cols="minmax(0,1.4fr) minmax(0,1fr) 4.5rem"
        head={[t({ en: "Person", ro: "Persoană" }), t({ en: "Role", ro: "Rol" }), t({ en: "Sure", ro: "Sigur" })]}
        rows={people.map((c) => [
          <span>
            <span className="block truncate font-medium">{c.name}</span>
            <span className="block truncate font-mono text-[11px] text-[var(--color-ink-500)]">{c.email}</span>
          </span>,
          <span className="text-[var(--color-ink-700)]">{t(ROLE[c.roleGroup] ?? { en: c.roleGroup, ro: c.roleGroup })}</span>,
          <span className="tabular">{pct(c.confidence, lang)}</span>,
        ])}
      />
    </CardFrame>
  );
}

/** Spend: source, used and what's left. */
export function SpendCard() {
  const { t, lang } = useI18n();
  const rows: [string, string, string][] = [
    ["Claude", dollars(SPENT_TODAY.claude, lang), dollars(BUDGETS.claude_usd - SPENT_TODAY.claude, lang)],
    [t({ en: "Web search", ro: "Căutare web" }), dollars(SPENT_TODAY.serper, lang), dollars(BUDGETS.serper_usd - SPENT_TODAY.serper, lang)],
    [t({ en: "Registry", ro: "Registru" }), `${SPENT_TODAY.listafirme} cr`, `${BUDGETS.listafirme_credits - SPENT_TODAY.listafirme} cr`],
  ];
  return (
    <CardFrame title={t({ en: "Spend today", ro: "Costuri azi" })}>
      <Grid cols="minmax(0,1fr) 5rem 5rem" head={[t({ en: "Source", ro: "Sursă" }), t({ en: "Used", ro: "Folosit" }), t({ en: "Left", ro: "Rămas" })]} rows={rows.map((r) => r.map((c, i) => <span className={i ? "tabular" : ""}>{c}</span>))} />
    </CardFrame>
  );
}

/** Outreach queue: status first, then lead and channel. */
export function QueueCard() {
  const { t } = useI18n();
  const queue = live.filter((l) => l.contacts.length).slice(0, 6);
  const states: { label: Bi; tone: "ok" | "warn" | "neutral" }[] = [
    { label: { en: "Draft ready", ro: "Ciornă gata" }, tone: "warn" },
    { label: { en: "Scheduled", ro: "Programat" }, tone: "ok" },
    { label: { en: "Needs review", ro: "De verificat" }, tone: "neutral" },
  ];
  return (
    <CardFrame title={t({ en: "Outreach queue", ro: "Coada de mesaje" })} meta={String(queue.length)} action={<a href={href.leads} className={linkAction}>{t({ en: "All", ro: "Toate" })}</a>}>
      <Grid
        cols="7.5rem minmax(0,1.6fr) 4rem"
        head={[t({ en: "Status", ro: "Stare" }), t({ en: "Lead", ro: "Lead" }), t({ en: "Via", ro: "Prin" })]}
        rows={queue.map((l, i) => {
          const s = states[i % states.length]!;
          return [<StatusPill tone={s.tone}>{t(s.label)}</StatusPill>, <LeadLink l={l} />, <span className="text-[var(--color-ink-500)]">{i % 3 === 2 ? t({ en: "Call", ro: "Telefon" }) : "Email"}</span>];
        })}
      />
    </CardFrame>
  );
}

/** Why a lead scored what it did, top reasons only. */
export function WhyCard({ lead }: { lead: Lead }) {
  const { t, lang } = useI18n();
  const top = Object.entries(lead.score.points).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return (
    <CardFrame title={lead.name} meta={tierLabel(lead.score.tier, lang)}>
      <div className="flex items-center gap-3 px-3 py-3">
        <Score value={lead.score.score} size="lg" />
        <ul className="min-w-0 flex-1 space-y-1 text-sm">
          {top.map(([k, v]) => (
            <li key={k} className="flex justify-between gap-2">
              <span className="truncate text-[var(--color-ink-700)]">{t(REASON[k] ?? { en: k, ro: k })}</span>
              <span className="tabular font-medium">+{v}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex items-center justify-between border-t border-[var(--color-ink-100)] px-3 py-2">
        <StatusPill tone={tierTone[lead.score.tier]}>{tierLabel(lead.score.tier, lang)}</StatusPill>
        <a href={href.lead(lead.id)} className="text-xs font-medium text-[var(--color-brand-700)] hover:underline">
          {t({ en: "Open lead", ro: "Deschide leadul" })}
        </a>
      </div>
    </CardFrame>
  );
}
