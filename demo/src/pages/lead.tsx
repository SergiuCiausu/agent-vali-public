/**
 * One lead: mirrors the real /leads/[id] page (back link, SectionHeader with
 * the favorites star and the stage, the pipeline tracker, then the tabs).
 * The ICP card shows the real icp_score.ts result for the mock company; the
 * job ads are matched to the employer with the real job_postings.ts rules.
 */
import { useState, type ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Mail, Minus, Phone, Play } from "lucide-react";
import { cn } from "@agent-vali/ui";
import { emailCandidates } from "@prospect/core/cs_names";
import { ICP_TIER } from "@prospect/core/vocab/lead";
import { placeText } from "@prospect/core/ro_format";
import { useI18n, type Bi } from "../i18n";
import { href } from "../router";
import { money, num, pct } from "../format";
import { FinChart } from "../components/fin-chart";
import { registryRecord, type Company } from "../data/mock";
import { jobMatch, leadById, QUALIFICATION, type Lead } from "../data/pipeline";
import { CONTACT_SOURCE, EMAIL_STATUS, REASON, ROLE, tierLabel } from "../labels";
import {
  ActionBar, ago, BackLink, buttonClass, cardClass, Empty, eyebrowClass, fmtDate, fmtDateTime, PageHeader, Pill, sectionTitleClass, StarButton, StepRail,
  TabBar, type DemoAction, type RailStatus, type TabLink, type Tone,
} from "../components/leads/kit";
import { activityText, employeesText, sourceText, StagePill, stageText } from "../components/leads/lead-row";
import { toggleStar, useStars } from "../components/leads/favorites";

type TabId = "overview" | "financials" | "contacts" | "jobs" | "seap" | "outreach" | "needs" | "solutions" | "offers" | "history";

/** Old demo links used "procurement" for the public-procurement tab. */
const ALIAS: Record<string, TabId> = { procurement: "seap" };

export function LeadPage({ id, tab }: { id: string; tab: string }) {
  const { t, lang } = useI18n();
  const stars = useStars();
  const [status, setStatus] = useState<string | null>(null);
  const lead = leadById(id);

  if (!lead) {
    return (
      <div className="max-w-[1200px]">
        <BackLink href={href.leads}>{t({ en: "Leads", ro: "Leaduri" })}</BackLink>
        <Empty
          className="mt-4"
          title={t({ en: "Lead not found", ro: "Leadul nu există" })}
          description={t({ en: "It may have been an old link.", ro: "Poate a fost un link vechi." })}
          action={
            <a href={href.leads} className={buttonClass("secondary", "sm")}>
              {t({ en: "Back to leads", ro: "Înapoi la leaduri" })}
            </a>
          }
        />
      </div>
    );
  }

  const run = (a: DemoAction | { label: string }) =>
    setStatus(t({ en: `“${a.label}” would start a run here. The demo has no runner, so nothing changes.`, ro: `„${a.label}” ar porni aici o rulare. Demo-ul nu rulează scripturi, deci nu se schimbă nimic.` }));

  const people = lead.contacts.filter((c) => c.kind === "person");
  const hasContacts = people.length > 0;
  const draftLocked = lead.stage === "contacts_found" ? null : t({ en: "Opens when the lead reaches the “Draft the messages” step.", ro: "Se deschide când leadul ajunge la pasul „Redactează mesajele”." });
  const auditLocked = t({ en: "Opens when the lead reaches the “Audit” step.", ro: "Se deschide când leadul ajunge la pasul „Audit”." });
  const offersLocked = t({ en: "Opens when the lead reaches the “Solutions and offers” step.", ro: "Se deschide când leadul ajunge la pasul „Soluții și oferte”." });
  const openJobs = lead.jobs.filter((j) => j.daysAgo <= 30).length;

  const defs: Array<Omit<TabLink, "href"> & { id: TabId }> = [
    { id: "overview", label: t({ en: "Overview", ro: "Prezentare" }) },
    { id: "financials", label: t({ en: "Financials", ro: "Financiar" }), count: lead.years.length },
    { id: "contacts", label: t({ en: "Contacts", ro: "Contacte" }), count: lead.contacts.length },
    { id: "jobs", label: t({ en: "Hiring", ro: "Angajări" }), count: openJobs || undefined },
    { id: "seap", label: t({ en: "Tenders", ro: "Licitații" }), count: lead.procurement.length || undefined },
    { id: "outreach", label: t({ en: "Outreach", ro: "Prospectare" }), count: 0, locked: draftLocked },
    { id: "needs", label: t({ en: "Needs", ro: "Nevoi" }), count: 0, locked: auditLocked },
    { id: "solutions", label: t({ en: "Solutions", ro: "Soluții" }), count: 0, locked: offersLocked },
    { id: "offers", label: t({ en: "Offers", ro: "Oferte" }), count: 0, locked: offersLocked },
    { id: "history", label: t({ en: "Stage history", ro: "Istoric etape" }), count: stageHistory(lead).length },
  ];
  const tabs: Array<TabLink & { id: TabId }> = defs.map((x) => ({ ...x, href: href.lead(lead.id, x.id) }));

  const wanted = (ALIAS[tab] ?? tab) as TabId;
  const active: TabId = tabs.some((x) => x.id === wanted && !x.locked) ? wanted : "overview";
  const last = lead.years.at(-1)!;
  const subtitle = [
    placeText({ city: lead.city, county: lead.county, country: "RO" }),
    activityText(lead, lang, true),
    `${employeesText(lead.employees, lang, true)} (MFP ${last.year})`,
  ]
    .filter(Boolean)
    .join(" · ");

  const panels: Record<TabId, ReactNode> = {
    overview: <Overview lead={lead} />,
    financials: <Financials lead={lead} onRun={run} />,
    contacts: <Contacts lead={lead} onRun={run} />,
    jobs: <Jobs lead={lead} onRun={run} />,
    seap: <Seap lead={lead} onRun={run} />,
    outreach: (
      <Empty
        title={t({ en: "No outreach yet", ro: "Nicio prospectare încă" })}
        description={t({ en: "Drafts for each channel show up here. Nothing is sent until you run “Send the messages”.", ro: "Ciornele pentru fiecare canal apar aici. Nu se trimite nimic până nu rulați „Trimite mesajele”." })}
        action={<ActionBar onRun={run} actions={[{ label: t({ en: "Draft the messages", ro: "Redactează mesajele" }), cost: "ai" }]} />}
      />
    ),
    needs: null,
    solutions: null,
    offers: null,
    history: <History lead={lead} />,
  };

  return (
    <div className="max-w-[1200px]">
      <BackLink href={href.leads}>{t({ en: "Leads", ro: "Leaduri" })}</BackLink>
      <PageHeader
        className="mt-2"
        title={lead.name}
        subtitle={subtitle}
        actions={
          <>
            <StarButton on={stars.has(lead.id)} onToggle={() => toggleStar(lead.id)} size="header" />
            <StagePill stage={lead.stage} />
          </>
        }
      />
      <PipelineTracker lead={lead} hasContacts={hasContacts} onRun={run} />
      {status ? (
        <p role="status" className="mt-3 rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-canvas)] px-3 py-2 text-[12.5px] text-[var(--color-ink-700)]">
          {status}
        </p>
      ) : null}
      <div className="mt-6">
        <TabBar tabs={tabs} active={active} />
        <div role="tabpanel" className="pt-5" key={active}>
          {panels[active]}
        </div>
      </div>
    </div>
  );
}

// --- pipeline tracker ---------------------------------------------------------------

const STEPS: Array<{ id: string; label: Bi; tab: TabId }> = [
  { id: "contacts", label: { en: "Find contacts", ro: "Găsește contacte" }, tab: "contacts" },
  { id: "draft", label: { en: "Draft the messages", ro: "Redactează mesajele" }, tab: "outreach" },
  { id: "reply", label: { en: "Send and get a reply", ro: "Trimite și obține răspuns" }, tab: "outreach" },
  { id: "audit", label: { en: "Audit", ro: "Audit" }, tab: "needs" },
  { id: "offers", label: { en: "Solutions and offers", ro: "Soluții și oferte" }, tab: "offers" },
  { id: "send_offers", label: { en: "Send the offers", ro: "Trimite ofertele" }, tab: "offers" },
];

function PipelineTracker({ lead, hasContacts, onRun }: { lead: Lead; hasContacts: boolean; onRun: (a: { label: string }) => void }) {
  const { t, lang } = useI18n();
  const rejected = lead.stage === "rejected";
  const currentIdx = rejected ? 0 : hasContacts ? 1 : 0;
  const status = (i: number): RailStatus => (rejected ? (i === 0 ? "stopped" : "locked") : i < currentIdx ? "done" : i === currentIdx ? "current" : "locked");
  const next = hasContacts
    ? { label: t({ en: "Draft the messages", ro: "Redactează mesajele" }), why: t({ en: "The lead has contacts: Vali writes a first message for each channel, for you to review.", ro: "Leadul are contacte: Vali scrie un prim mesaj pe fiecare canal, pe care îl verificați." }), cost: t({ en: "Claude", ro: "Claude" }) }
    : { label: t({ en: "Fetch the administrators from the registry", ro: "Preia administratorii din listafirme" }), why: t({ en: "ANAF and MFP list no people. The registry has the administrators and the website.", ro: "ANAF și MFP nu listează persoane. listafirme are administratorii și website-ul." }), cost: t({ en: "Credits", ro: "Credite" }) };
  const reason = lead.score.reasons.map((r) => t(REASON[r] ?? { en: r, ro: r })).join(", ");

  return (
    <section aria-label={t({ en: "Flow", ro: "Flux" })} className={cn(cardClass, "mt-5")}>
      <StepRail
        className="hidden px-3 pt-4 pb-3 md:grid"
        items={STEPS.map((s, i) => ({ key: s.id, label: t(s.label), status: status(i), href: href.lead(lead.id, s.tab) }))}
      />
      <div className="px-4 pt-4 pb-3 md:hidden">
        <div className="text-[12.5px] font-medium text-[var(--color-ink-900)]">
          {t({ en: `Step ${currentIdx + 1} of ${STEPS.length}`, ro: `Pasul ${currentIdx + 1} din ${STEPS.length}` })} · {t(STEPS[currentIdx]!.label)}
        </div>
        <div className="mt-2 flex gap-1" aria-hidden>
          {STEPS.map((s, i) => (
            <span
              key={s.id}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                { done: "bg-[var(--color-brand-600)]", current: "bg-[var(--color-brand-300)]", locked: "bg-[var(--color-ink-200)]", stopped: "bg-[var(--color-danger)]" }[status(i)],
              )}
            />
          ))}
        </div>
      </div>
      <div className="border-t border-[var(--color-ink-200)] px-4 py-3.5 md:px-5">
        {rejected ? (
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="danger">{t({ en: "Flow closed: rejected", ro: "Flux închis: respins" })}</Pill>
            <span className="text-[12.5px] text-[var(--color-ink-700)]">
              {t({ en: "ICP score", ro: "Scor ICP" })}: {reason} · {fmtDateTime(ago(lead.discoveredDaysAgo, 9, 12), lang)}
            </span>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className={eyebrowClass}>{t({ en: "Next", ro: "Urmează" })}</div>
              <div className="mt-0.5 text-[14px] font-semibold text-[var(--color-ink-900)]">{next.label}</div>
              <p className="mt-0.5 text-[12.5px] text-[var(--color-ink-700)]">{next.why}</p>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
              <button
                type="button"
                onClick={() => onRun(next)}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--color-brand-600)] px-3.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[var(--color-brand-700)]"
              >
                <Play size={13} aria-hidden /> {next.label}
              </button>
              <span className="text-[11px] font-medium text-[var(--color-warn)]">{next.cost}</span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

// --- overview -----------------------------------------------------------------------

function Overview({ lead }: { lead: Lead }) {
  const { t, lang } = useI18n();
  const reg = registryRecord(lead);
  const last = lead.years.at(-1)!;
  const yes = t({ en: "Yes", ro: "Da" });
  const no = t({ en: "No", ro: "Nu" });
  const completeness: Array<[Bi, boolean]> = [
    [{ en: "Company data", ro: "Date companie" }, true],
    [{ en: "Has contacts", ro: "Are contacte" }, lead.contacts.length > 0],
    [{ en: "AI needs", ro: "Nevoi AI" }, false],
    [{ en: "Needs from the audit", ro: "Nevoi din audit" }, false],
    [{ en: "Solutions", ro: "Soluții" }, false],
    [{ en: "Simulated audit", ro: "Audit simulat" }, false],
    [{ en: "Ready for solutions", ro: "Gata pentru soluții" }, false],
    [{ en: "Ready for offers", ro: "Gata pentru oferte" }, false],
  ];
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <div className="lg:col-span-3">
        <SnapshotStrip lead={lead} />
      </div>
      <div className="grid content-start gap-5">
        <IcpScoreCard lead={lead} />
        <div className={cn(cardClass, "p-5")}>
          <h3 className={cn(eyebrowClass, "mb-2")}>{t({ en: "Company", ro: "Companie" })}</h3>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px]">
            <CompanyRow label={t({ en: "Tax ID (CUI)", ro: "CUI" })} value={lead.cui} src="ANAF" />
            <CompanyRow label={t({ en: "Trade reg. no.", ro: "Nr. Reg. Com." })} value={reg.regCom} src="ANAF" />
            <CompanyRow label={t({ en: "Legal form", ro: "Formă juridică" })} value={lead.legalForm} src="ANAF" />
            <CompanyRow label={t({ en: "Status", ro: "Stare" })} value={lead.inactive ? t({ en: "Inactive", ro: "Inactivă" }) : t({ en: "Active", ro: "Activă" })} src="ANAF" />
            <CompanyRow label={t({ en: "Registered", ro: "Înregistrată" })} value={fmtDate(new Date(reg.registeredOn), lang)} src="ANAF" />
            <CompanyRow label={t({ en: "Address", ro: "Adresă" })} value={reg.address} src="ANAF" />
            <CompanyRow label={t({ en: "Phone", ro: "Telefon" })} value={reg.phone} src="ANAF" />
            <CompanyRow label="CAEN" value={activityText(lead, lang, true)} src="lead" />
            <CompanyRow label={t({ en: "VAT", ro: "TVA" })} value={reg.vatPayer ? yes : no} src="ANAF" />
            <CompanyRow label="e-Factura" value={reg.eInvoice ? yes : no} src="ANAF" />
            <CompanyRow label="Website" value={lead.paidLookup ? lead.domain : null} src={lead.paidLookup ? "listafirme" : null} />
            <CompanyRow label={t({ en: "Lead source", ro: "Sursa leadului" })} value={sourceText(lead.source, lang)} />
            <CompanyRow label={t({ en: "Last updated", ro: "Ultima actualizare" })} value={fmtDateTime(ago(Math.max(0, lead.discoveredDaysAgo - 1), 11, 40), lang)} />
          </dl>
        </div>
      </div>

      <div className={cn(cardClass, "p-5 lg:col-span-2")}>
        <h3 className={cn(eyebrowClass, "mb-2")}>
          {t({ en: "Contacts", ro: "Contacte" })} ({lead.contacts.length})
        </h3>
        {lead.contacts.length === 0 ? (
          <div className="text-[13px] text-[var(--color-ink-500)]">
            {t({ en: "No contacts yet.", ro: "Niciun contact asociat." })}{" "}
            {t({ en: "ANAF and MFP list no people. Fetch the administrators from the registry to create contacts.", ro: "ANAF și MFP nu listează persoane. Preluați administratorii din listafirme pentru a crea contacte." })}
          </div>
        ) : (
          <ul className="divide-y divide-[var(--color-ink-200)]">
            {lead.contacts.map((c, i) => (
              <li key={c.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                    <span className="truncate font-medium text-[var(--color-ink-900)]">{c.kind === "role_inbox" ? c.email : c.name}</span>
                    <span className="truncate text-[var(--color-ink-500)]">{c.kind === "role_inbox" ? t(ROLE[c.roleGroup] ?? { en: c.title, ro: c.title }) : c.title}</span>
                  </div>
                  {c.kind === "person" ? (
                    <div className="mt-0.5 inline-flex items-center gap-1 font-mono text-[12px] text-[var(--color-ink-700)]">
                      <Mail size={12} aria-hidden />
                      {c.email}
                    </div>
                  ) : null}
                </div>
                {c.kind === "person" ? (
                  <span className="shrink-0 text-[12px] text-[var(--color-ink-500)]">
                    {i === 0 ? (
                      <>
                        {t({ en: "Outreach contact", ro: "Contact de prospectare" })} · <span className="text-[var(--color-brand-700)]">{t({ en: "picked automatically", ro: "ales automat" })}</span>
                      </>
                    ) : (
                      <span className="text-[var(--color-brand-700)]">{t({ en: "Use for outreach", ro: "Folosește pentru prospectare" })}</span>
                    )}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {last.profit < 0 ? (
          <p className="mt-3 text-[12px] text-[var(--color-ink-500)]">
            {t({ en: `Closed ${last.year} at a loss of ${money(-last.profit, lang, true)}.`, ro: `A încheiat ${last.year} cu o pierdere de ${money(-last.profit, lang, true)}.` })}
          </p>
        ) : null}
      </div>

      <div className={cn(cardClass, "p-5 lg:col-span-3")}>
        <h3 className={cn(eyebrowClass, "mb-2")}>{t({ en: "Completeness", ro: "Grad de completare" })}</h3>
        <div className="grid grid-cols-2 gap-3 text-[13px] md:grid-cols-4">
          {completeness.map(([k, v]) => (
            <div key={k.en} className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--color-canvas)] px-3 py-2">
              <span className="text-[var(--color-ink-700)]">{t(k)}</span>
              <Pill tone={v ? "ok" : "neutral"}>{v ? yes : no}</Pill>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CompanyRow({ label, value, src }: { label: string; value: ReactNode; src?: string | null }) {
  const empty = value == null || value === "";
  return (
    <>
      <dt className="text-[var(--color-ink-500)]">{label}</dt>
      <dd className="flex min-w-0 items-baseline justify-between gap-2">
        <span className={cn("min-w-0 flex-1", empty ? "text-[var(--color-ink-500)]" : "break-words text-[var(--color-ink-900)]")}>{empty ? "—" : value}</span>
        {!empty && src ? <span className="shrink-0 text-[10px] tracking-wide text-[var(--color-ink-500)] uppercase">{src}</span> : null}
      </dd>
    </>
  );
}

/** "Why this tier": every rule that scored, with its points, from the real scorer. */
function IcpScoreCard({ lead }: { lead: Lead }) {
  const { t, lang } = useI18n();
  const s = lead.score;
  const label = (r: string) => t(REASON[r] ?? { en: r.replace(/_/g, " "), ro: r.replace(/_/g, " ") });
  const rows = Object.entries(s.points).sort((a, b) => b[1] - a[1]);
  const weights = QUALIFICATION.scoring as Record<string, number | undefined>;
  return (
    <div className={cn(cardClass, "p-5")}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={eyebrowClass}>{t({ en: "ICP score", ro: "Scor ICP" })}</h3>
        <span className="text-[11.5px] text-[var(--color-ink-500)]">
          {t({ en: "Calculated", ro: "Calculat" })} {fmtDateTime(ago(lead.discoveredDaysAgo, 9, 12), lang)}
        </span>
      </div>
      {s.rejected ? (
        <div className="grid gap-1.5 text-[13px]">
          <p className="text-[var(--color-ink-900)]">
            <strong className="font-semibold">{t({ en: "Rejected by a rule:", ro: "Respins de o regulă:" })}</strong> {s.reasons.map(label).join(", ")}.
          </p>
          <p className="text-[12px] text-[var(--color-ink-500)]">{t({ en: "The rules are in config/qualification.json → reject_if.", ro: "Regulile sunt în config/qualification.json → reject_if." })}</p>
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="flex items-center gap-2.5">
            <Pill tone={ICP_TIER.tone(s.tier)}>{tierLabel(s.tier, lang)}</Pill>
            <span className="font-mono text-[15px] font-semibold text-[var(--color-ink-900)] tabular-nums">{s.score}</span>
            <span className="text-[12px] text-[var(--color-ink-500)]">{t({ en: "points", ro: "puncte" })}</span>
          </div>
          {rows.length === 0 ? (
            <p className="text-[13px] text-[var(--color-ink-500)]">{t({ en: "No rule scored any points.", ro: "Nicio regulă nu a adus puncte." })}</p>
          ) : (
            <ul className="grid gap-1 text-[13px]">
              {rows.map(([r, p]) => (
                <li key={r} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-[var(--color-ink-900)]">{label(r)}</span>
                  <span className="shrink-0 font-mono text-[var(--color-ink-700)] tabular-nums">+{p}</span>
                </li>
              ))}
            </ul>
          )}
          <details className="text-[12px]">
            <summary className="w-fit cursor-pointer text-[var(--color-ink-700)] select-none hover:text-[var(--color-ink-900)]">{t({ en: "Rules that did not score", ro: "Reguli care nu au adus puncte" })}</summary>
            <ul className="mt-1.5 grid gap-1">
              {Object.entries(weights)
                .filter(([k, w]) => typeof w === "number" && w > 0 && !(k in s.points))
                .map(([k, w]) => (
                  <li key={k} className="flex items-baseline justify-between gap-3 text-[var(--color-ink-500)]">
                    <span>{label(k)}</span>
                    <span className="font-mono tabular-nums">0/{w}</span>
                  </li>
                ))}
            </ul>
          </details>
        </div>
      )}
    </div>
  );
}

// --- financials ---------------------------------------------------------------------

function Delta({ now, before, year }: { now: number; before: number | undefined; year: number | undefined }) {
  const { t, lang } = useI18n();
  if (before == null || before === 0) return <dd className="mt-1 text-[12px] text-[var(--color-ink-500)]">{t({ en: "No earlier filing to compare", ro: "Fără bilanț anterior de comparat" })}</dd>;
  const ratio = (now - before) / Math.abs(before);
  const dir = Math.abs(ratio) < 0.005 ? "flat" : ratio > 0 ? "up" : "down";
  const good = dir === "flat" ? null : dir === "up";
  const Icon = dir === "up" ? ArrowUpRight : dir === "down" ? ArrowDownRight : Minus;
  return (
    <dd className={cn("mt-1 inline-flex items-center gap-1 text-[12px] font-medium", good === true ? "text-[var(--color-ok)]" : good === false ? "text-[var(--color-danger)]" : "text-[var(--color-ink-700)]")}>
      <Icon size={13} aria-hidden className="shrink-0" />
      <span>{`${ratio > 0 ? "+" : ""}${pct(ratio, lang, 1)} ${t({ en: "vs", ro: "față de" })} ${year ?? ""}`}</span>
    </dd>
  );
}

function SnapshotStrip({ lead }: { lead: Lead }) {
  const { t, lang } = useI18n();
  const ys = lead.years;
  const last = ys.at(-1)!;
  const prev = ys.at(-2);
  const items: Array<{ key: string; label: string; value: string; now: number; before: number | undefined }> = [
    { key: "rev", label: t({ en: "Revenue", ro: "Cifră de afaceri" }), value: money(last.turnover, lang, true), now: last.turnover, before: prev?.turnover },
    { key: "profit", label: t({ en: "Net profit", ro: "Profit net" }), value: money(last.profit, lang, true), now: last.profit, before: prev?.profit },
    { key: "emp", label: t({ en: "Employees", ro: "Angajați" }), value: num(last.employees, lang), now: last.employees, before: prev?.employees },
    { key: "assets", label: t({ en: "Fixed assets", ro: "Active imobilizate" }), value: money(last.fixedAssets, lang, true), now: last.fixedAssets, before: prev?.fixedAssets },
  ];
  return (
    <section className={cardClass}>
      <header className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="text-[13px] font-semibold text-[var(--color-ink-900)]">
            {t({ en: "Latest filing", ro: "Ultimul bilanț" })} · {last.year}
          </h3>
          <Pill tone="warn">{t({ en: "Mock data", ro: "Date simulate" })}</Pill>
        </div>
        <a href={href.lead(lead.id, "financials")} className="text-[12px] font-medium text-[var(--color-brand-700)] hover:underline">
          {t({ en: "Trend", ro: "Tendință" })} {ys[0]!.year}–{last.year} →
        </a>
      </header>
      <dl className="grid grid-cols-1 px-1 pt-1 pb-2 min-[420px]:grid-cols-2 lg:grid-cols-4">
        {items.map((s, i) => (
          <div key={s.key} className={cn("min-w-0 px-4 py-3", i > 0 && "lg:border-l lg:border-[var(--color-ink-200)]")}>
            <dt className="text-[12px] text-[var(--color-ink-700)]">{s.label}</dt>
            <dd className="mt-0.5 text-[20px] leading-tight font-semibold text-[var(--color-ink-900)] tabular-nums">{s.value}</dd>
            <Delta now={s.now} before={s.before} year={prev?.year} />
          </div>
        ))}
      </dl>
    </section>
  );
}

function Financials({ lead, onRun }: { lead: Lead; onRun: (a: DemoAction) => void }) {
  const { t, lang } = useI18n();
  const ys = lead.years;
  const last = ys.at(-1)!;
  const fin = lead.fin;
  const margin = last.turnover > 0 ? last.profit / last.turnover : null;
  const signed = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : ""}${pct(v / 100, lang)}`);
  const health: Array<{ label: string; value: string; meaning: string }> = [
    { label: t({ en: "Net margin", ro: "Marjă netă" }), value: margin == null ? "—" : pct(margin, lang, 1), meaning: t({ en: "Net profit ÷ revenue. 5% or more counts as healthy.", ro: "Profit net ÷ cifra de afaceri. Peste 5% se consideră sănătos." }) },
    { label: t({ en: "Revenue trend", ro: "Evoluția cifrei de afaceri" }), value: signed(fin?.turnover_growth_pct), meaning: t({ en: "Change over the last three years. Growth adds ICP points.", ro: "Schimbarea din ultimii trei ani. Creșterea aduce puncte ICP." }) },
    { label: t({ en: "Fixed assets trend", ro: "Evoluția activelor imobilizate" }), value: signed(fin?.fixed_assets_growth_pct), meaning: t({ en: "Rising fixed assets mean the company is investing in equipment.", ro: "Activele imobilizate în creștere arată că firma investește în utilaje." }) },
    { label: t({ en: "Revenue per employee", ro: "Cifră de afaceri pe angajat" }), value: money(last.turnover / Math.max(1, last.employees), lang, true), meaning: t({ en: "How much each person brings in.", ro: "Cât aduce fiecare om." }) },
  ];
  const rows: Array<{ label: string; get: (y: Company["years"][number]) => string }> = [
    { label: t({ en: "Revenue", ro: "Cifră de afaceri" }), get: (y) => money(y.turnover, lang) },
    { label: t({ en: "Net profit", ro: "Profit net" }), get: (y) => money(y.profit, lang) },
    { label: t({ en: "Fixed assets", ro: "Active imobilizate" }), get: (y) => money(y.fixedAssets, lang) },
    { label: t({ en: "Employees", ro: "Număr mediu de salariați" }), get: (y) => num(y.employees, lang) },
  ];
  const newestFirst = [...ys].reverse();
  return (
    <div className="grid gap-5">
      <section className={cn(cardClass, "p-5")}>
        <h3 className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-[var(--color-ink-900)]">
          {t({ en: "Financial data", ro: "Date financiare" })} {ys[0]!.year}–{last.year}
          <Pill tone="warn">{t({ en: "Mock data", ro: "Date simulate" })}</Pill>
        </h3>
        <p className="mt-0.5 text-[12px] text-[var(--color-ink-500)]">
          {t({ en: `${ys.length} filed balance sheets · ANAF`, ro: `${ys.length} bilanțuri depuse · ANAF` })}
        </p>
        <div className="mt-3">
          <ActionBar onRun={onRun} actions={[{ label: t({ en: "Update the filings from ANAF", ro: "Actualizează bilanțurile din ANAF" }), cost: "free" }]} />
        </div>
        <div className="mt-5">
          <FinChart years={ys} />
        </div>
      </section>

      <section className={cn(cardClass, "p-5")}>
        <h3 className={sectionTitleClass}>{t({ en: `Financial health in ${last.year}`, ro: `Sănătate financiară în ${last.year}` })}</h3>
        <dl className="mt-3 grid grid-cols-1 gap-x-5 text-[13px] sm:grid-cols-[minmax(150px,220px)_minmax(0,max-content)_minmax(0,1fr)]">
          {health.map((h) => (
            <div key={h.label} className="contents">
              <dt className="pt-2.5 text-[var(--color-ink-700)] sm:border-t sm:border-[var(--color-ink-200)] sm:py-2.5">{h.label}</dt>
              <dd className="font-semibold whitespace-nowrap text-[var(--color-ink-900)] tabular-nums sm:border-t sm:border-[var(--color-ink-200)] sm:py-2.5">{h.value}</dd>
              <dd className="pb-2.5 text-[12.5px] text-[var(--color-ink-500)] sm:border-t sm:border-[var(--color-ink-200)] sm:py-2.5">{h.meaning}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={cardClass}>
        <header className="flex flex-wrap items-baseline justify-between gap-2 px-5 pt-5">
          <h3 className={sectionTitleClass}>{t({ en: "Year by year", ro: "An cu an" })}</h3>
          <span className="text-[12px] text-[var(--color-ink-500)]">{t({ en: "Amounts in RON · newest first", ro: "Sume în RON · cele mai recente primele" })}</span>
        </header>
        <div className="mt-3 overflow-x-auto pb-2">
          <table className="w-full min-w-max border-separate border-spacing-0 text-[12.5px] tabular-nums">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-[1] border-b border-[var(--color-ink-200)] bg-[var(--color-surface)] px-5 py-2 text-left font-medium text-[var(--color-ink-700)]">
                  {t({ en: "Indicator", ro: "Indicator" })}
                </th>
                {newestFirst.map((y, i) => (
                  <th key={y.year} scope="col" className={cn("border-b border-[var(--color-ink-200)] px-3 py-2 text-right font-semibold", i === 0 ? "text-[var(--color-ink-900)]" : "text-[var(--color-ink-700)]")}>
                    {y.year}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="group">
                  <th scope="row" className="sticky left-0 z-[1] border-t border-[var(--color-ink-200)] bg-[var(--color-surface)] px-5 py-1.5 text-left font-normal whitespace-nowrap text-[var(--color-ink-700)] transition-colors duration-150 group-hover:bg-[var(--color-canvas)]">
                    {r.label}
                  </th>
                  {newestFirst.map((y, i) => (
                    <td key={y.year} className={cn("border-t border-[var(--color-ink-200)] px-3 py-1.5 text-right whitespace-nowrap text-[var(--color-ink-900)] transition-colors duration-150 group-hover:bg-[var(--color-canvas)]", i === 0 && "font-semibold")}>
                      {r.get(y)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// --- contacts -----------------------------------------------------------------------

const SENIORITY: Record<string, Bi> = {
  owner: { en: "owner", ro: "proprietar" },
  director: { en: "director", ro: "director" },
  manager: { en: "manager", ro: "manager" },
};

function Contacts({ lead, onRun }: { lead: Lead; onRun: (a: DemoAction) => void }) {
  const { t, lang } = useI18n();
  const people = lead.contacts.filter((c) => c.kind === "person");
  const inboxes = lead.contacts.filter((c) => c.kind === "role_inbox");
  const reg = registryRecord(lead);
  const bar = (
    <ActionBar
      onRun={onRun}
      actions={[
        { label: lead.paidLookup ? t({ en: "Fetch the administrators again", ro: "Preia din nou administratorii" }) : t({ en: "Fetch the administrators from the registry", ro: "Preia administratorii din listafirme" }), cost: "credits" },
        { label: t({ en: "Find contacts by department", ro: "Găsește contacte pe departamente" }), cost: "search", note: t({ en: "Serper, 858 left", ro: "Serper, 858 rămase" }) },
        {
          label: t({ en: "Complete the contact details", ro: "Completează datele contactelor" }),
          cost: "free",
          blocked: people.length ? null : t({ en: "The lead has no contacts yet.", ro: "Leadul nu are încă contacte." }),
        },
      ]}
    />
  );

  if (lead.contacts.length === 0) {
    return (
      <Empty
        title={t({ en: "No contacts linked to this lead yet", ro: "Niciun contact asociat încă acestui lead" })}
        description={t({
          en: "ANAF and MFP list no people. The registry's administrators become contacts; “Find contacts by department” reads the company website, department inboxes, job ads and LinkedIn search results.",
          ro: "ANAF și MFP nu listează persoane. Administratorii din listafirme devin contacte; „Găsește contacte pe departamente” citește site-ul companiei, inboxurile de departament, anunțurile de angajare și rezultatele de căutare LinkedIn.",
        })}
        action={bar}
      />
    );
  }

  return (
    <div className="grid gap-4">
      {bar}
      {people.length > 0 ? (
        <ul className={cn(cardClass, "divide-y divide-[var(--color-ink-200)]")}>
          {people.map((c, i) => {
            const st = EMAIL_STATUS[c.emailStatus];
            const guesses = c.source === "email_pattern" ? emailCandidates(c.name, lead.domain, 3).filter((e) => e !== c.email) : [];
            return (
              <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14px] font-medium text-[var(--color-ink-900)]">{c.name}</span>
                    {i === 0 ? <Pill tone="brand">{t({ en: "Chosen", ro: "Ales" })}</Pill> : null}
                    <Pill tone={st.tone as Tone}>{t(st.label)}</Pill>
                    <Pill tone="info">{t(CONTACT_SOURCE[c.source])}</Pill>
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-[var(--color-ink-900)]">
                    {c.title}
                    {c.seniority ? <span className="text-[var(--color-ink-500)]"> · {t(SENIORITY[c.seniority]!)}</span> : null}
                    <span className="text-[var(--color-ink-500)]"> · {t(ROLE[c.roleGroup] ?? { en: c.roleGroup, ro: c.roleGroup })}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--color-ink-900)]">
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Mail size={12} aria-hidden />
                      {c.email}
                    </span>
                  </div>
                  {guesses.length ? (
                    <div className="mt-2 text-[11px] text-[var(--color-ink-500)]">
                      {t({ en: "Other address patterns (cs_names.ts):", ro: "Alte tipare de adresă (cs_names.ts):" })} <span className="font-mono">{guesses.join(", ")}</span>
                    </div>
                  ) : null}
                </div>
                <div className="flex flex-col items-end gap-1 text-[11px] text-[var(--color-ink-500)]">
                  <span className="tabular-nums">
                    {t({ en: "confidence", ro: "încredere" })} {pct(c.confidence, lang)}
                  </span>
                  <div className="flex gap-1">
                    <Pill tone="ok">Email</Pill>
                    <Pill tone="neutral">{t({ en: "No phone", ro: "Fără telefon" })}</Pill>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      <div className={cn(cardClass, "px-5 py-4")}>
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone="info">{t({ en: "Company line", ro: "Număr de firmă" })}</Pill>
          <span className="inline-flex items-center gap-1 font-mono text-[13px] text-[var(--color-ink-900)]">
            <Phone size={12} aria-hidden />
            {reg.phone}
          </span>
        </div>
        <p className="mt-1 text-[12.5px] text-[var(--color-ink-500)]">
          {t({
            en: "The company number registered with ANAF. Use it to call the switchboard. It isn't a person, so it can't get a draft.",
            ro: "Numărul companiei înregistrat la ANAF. Folosiți-l pentru apelul la centrală. Nu este o persoană, deci nu poate primi o ciornă.",
          })}
        </p>
      </div>
      {inboxes.length > 0 ? (
        <section className={cardClass}>
          <h3 className="px-5 pt-4 text-[11px] font-semibold tracking-[0.08em] text-[var(--color-ink-500)] uppercase">
            {t({ en: "Department inboxes", ro: "Inboxuri de departament" })} ({inboxes.length})
          </h3>
          <ul className="mt-2 divide-y divide-[var(--color-ink-200)]">
            {inboxes.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-[13px] break-all text-[var(--color-ink-900)]">
                    <Mail size={12} aria-hidden />
                    {c.email}
                  </span>
                  <Pill tone="ok">{t(EMAIL_STATUS[c.emailStatus].label)}</Pill>
                  <Pill tone="info">{t(ROLE[c.roleGroup] ?? { en: c.title, ro: c.title })}</Pill>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

// --- jobs ---------------------------------------------------------------------------

const JOB_SOURCE: Record<string, Bi> = {
  board: { en: "Job board", ro: "Site de joburi" },
  ats: { en: "company careers page", ro: "site-ul companiei" },
  registry: { en: "Public job registry", ro: "Registrul public de locuri de muncă" },
};

function Jobs({ lead, onRun }: { lead: Lead; onRun: (a: DemoAction) => void }) {
  const { t, lang } = useI18n();
  const bar = (
    <ActionBar
      onRun={onRun}
      actions={[{ label: lead.jobs.length ? t({ en: "Search job ads again", ro: "Caută din nou anunțuri de angajare" }) : t({ en: "Search job ads", ro: "Caută anunțuri de angajare" }), cost: "free" }]}
    />
  );
  if (!lead.jobs.length) {
    return (
      <Empty
        title={t({ en: "No job ads saved", ro: "Niciun anunț de angajare salvat" })}
        description={t({
          en: `Looks up the jobs ${lead.name} declared in the public job registry (free, by tax ID) and its ads on job boards. An ad shows which department is growing or short of people.`,
          ro: `Caută locurile de muncă declarate de ${lead.name} în registrul public (gratuit, după CUI) și anunțurile de pe site-urile de joburi. Un anunț arată ce departament crește sau e în criză de oameni.`,
        })}
        action={bar}
      />
    );
  }
  const open = lead.jobs.filter((j) => j.daysAgo <= 30);
  const closed = lead.jobs.filter((j) => j.daysAgo > 30);
  const posting = (j: Lead["jobs"][number]) => {
    const m = jobMatch(lead, j.employer, j.city);
    const isOpen = j.daysAgo <= 30;
    return (
      <li key={j.id} className="px-5 py-3.5">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
          <div className="min-w-0">
            <div className="text-[13.5px] font-medium break-words text-[var(--color-ink-900)]">{j.title}</div>
            <div className="mt-0.5 text-[12px] text-[var(--color-ink-500)]">
              {j.city} · {t({ en: "posted as", ro: "publicat ca" })} „{j.employer}”
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Pill tone="info">{t(ROLE[j.group] ?? { en: j.group, ro: j.group })}</Pill>
            {m === "name_fuzzy" ? (
              <span title={t({ en: `Posted by “${j.employer}”, a name only similar to the company's.`, ro: `Publicat de „${j.employer}”, un nume doar asemănător cu al companiei.` })}>
                <Pill tone="warn">{t({ en: "to check", ro: "de verificat" })}</Pill>
              </span>
            ) : m == null || m === "agency" ? (
              <Pill tone="danger">{t({ en: "other employer", ro: "alt angajator" })}</Pill>
            ) : null}
            <Pill tone={isOpen ? "ok" : "neutral"}>{isOpen ? t({ en: "Open", ro: "Deschis" }) : t({ en: "Expired", ro: "Expirat" })}</Pill>
          </div>
        </div>
        <div className="mt-1.5 text-[11.5px] text-[var(--color-ink-500)]">
          {t({ en: "found", ro: "găsit" })} {fmtDate(ago(j.daysAgo), lang)} · {t(JOB_SOURCE[j.source]!)}
        </div>
      </li>
    );
  };
  return (
    <div className="grid gap-4">
      {bar}
      <p className="text-[12px] text-[var(--color-ink-500)]">
        {t({
          en: "The employer named in each ad is matched to this company with the real job_postings.ts rules. Ad text is written by third parties: check it before quoting it.",
          ro: "Angajatorul din fiecare anunț e potrivit cu această companie după regulile reale din job_postings.ts. Textul anunțurilor e scris de terți: verificați-l înainte de a-l cita.",
        })}
      </p>
      <section className={cardClass}>
        <h3 className="px-5 pt-4 text-[14px] font-semibold text-[var(--color-ink-900)]">
          {t({ en: "Open", ro: "Deschise" })} <span className="font-normal text-[var(--color-ink-500)]">· {open.length}</span>
        </h3>
        {open.length ? (
          <ul className="mt-2 divide-y divide-[var(--color-ink-200)]">{open.map(posting)}</ul>
        ) : (
          <p className="px-5 pt-1 pb-4 text-[12.5px] text-[var(--color-ink-500)]">{t({ en: "No open ad at the last check.", ro: "Niciun anunț deschis la ultima verificare." })}</p>
        )}
      </section>
      {closed.length ? (
        <section className={cardClass}>
          <h3 className="px-5 pt-4 text-[14px] font-semibold text-[var(--color-ink-900)]">
            {t({ en: "Expired or withdrawn", ro: "Expirate sau retrase" })} <span className="font-normal text-[var(--color-ink-500)]">· {closed.length}</span>
          </h3>
          <ul className="mt-2 divide-y divide-[var(--color-ink-200)]">{closed.map(posting)}</ul>
        </section>
      ) : null}
    </div>
  );
}

// --- public procurement -------------------------------------------------------------

const PROCEDURE: Record<string, Bi> = {
  direct: { en: "Direct award", ro: "Achiziție directă" },
  open: { en: "Award notice", ro: "Anunț de atribuire" },
  simplified: { en: "Award notice", ro: "Anunț de atribuire" },
};

function Seap({ lead, onRun }: { lead: Lead; onRun: (a: DemoAction) => void }) {
  const { t, lang } = useI18n();
  const rows = [...lead.procurement].sort((a, b) => b.year - a.year);
  const bar = <ActionBar onRun={onRun} actions={[{ label: rows.length ? t({ en: "Search public tenders again", ro: "Caută din nou în SEAP" }) : t({ en: "Search public tenders", ro: "Caută licitațiile SEAP" }), cost: "free" }]} />;
  if (!rows.length) {
    return (
      <div className="grid gap-4">
        {bar}
        <section className={cn(cardClass, "px-5 py-4 text-[12.5px] text-[var(--color-ink-900)]")}>
          {t({
            en: `${lead.name} doesn't appear in public procurement: it sold nothing to public bodies and bought nothing through the system.`,
            ro: `${lead.name} nu apare în SEAP: nu a vândut către autorități prin achiziții directe și nu a cumpărat prin SEAP.`,
          })}
        </section>
      </div>
    );
  }
  const total = rows.reduce((s, r) => s + r.valueRon, 0);
  const span = rows.length > 1 ? `${rows.at(-1)!.year}–${rows[0]!.year}` : String(rows[0]!.year);
  return (
    <div className="grid gap-4">
      {bar}
      <section className={cn(cardClass, "px-5 py-4")}>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          {[
            [t({ en: "Sold to the state", ro: "Vândute către stat" }), num(rows.length, lang)],
            [t({ en: "Bought through SEAP", ro: "Cumpărate prin SEAP" }), "0"],
            [t({ en: "Total value", ro: "Valoare totală" }), money(total, lang, true)],
            [t({ en: "Period", ro: "Perioada" }), span],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="text-[11.5px] text-[var(--color-ink-500)]">{k}</dt>
              <dd className="text-[15px] font-semibold text-[var(--color-ink-900)] tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className={cardClass}>
        <div className="px-5 pt-4">
          <h3 className="text-[14px] font-semibold text-[var(--color-ink-900)]">
            {t({ en: "What it sells to the state", ro: "Ce vinde către stat" })} <span className="font-normal text-[var(--color-ink-500)]">· {rows.length}</span>
          </h3>
          <p className="mt-0.5 text-[12px] text-[var(--color-ink-500)]">
            {t({ en: "Contracts where the company was the supplier. They show what it makes, not which machines it owns.", ro: "Achiziții în care firma a fost furnizor. Arată ce produce, nu ce utilaje are." })}
          </p>
        </div>
        <ul className="mt-2 divide-y divide-[var(--color-ink-200)]">
          {rows.map((r) => (
            <li key={r.id} className="px-5 py-3.5">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium break-words text-[var(--color-ink-900)]">{t(r.object)}</div>
                  <div className="mt-0.5 text-[12px] break-words text-[var(--color-ink-500)]">
                    {t({ en: "to", ro: "către" })} {r.authority} · {money(r.valueRon, lang)}
                  </div>
                </div>
                <Pill tone="neutral">{t(PROCEDURE[r.procedure]!)}</Pill>
              </div>
              <div className="mt-1.5 text-[11.5px] text-[var(--color-ink-500)]">{r.year}</div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// --- stage history ------------------------------------------------------------------

function stageHistory(lead: Lead): Array<{ from: Lead["stage"] | null; to: Lead["stage"]; reason: Bi | null; at: Date }> {
  const d = lead.discoveredDaysAgo;
  const out: Array<{ from: Lead["stage"] | null; to: Lead["stage"]; reason: Bi | null; at: Date }> = [
    { from: null, to: "discovered", reason: { en: "MFP discovery", ro: "Descoperire MFP" }, at: ago(d, 9, 4) },
  ];
  if (lead.stage === "rejected") {
    const r = lead.score.reasons[0] ?? "";
    out.push({ from: "discovered", to: "rejected", reason: REASON[r] ?? { en: r, ro: r }, at: ago(d, 9, 12) });
  } else if (lead.stage !== "discovered") {
    out.push({ from: "discovered", to: "qualified", reason: { en: `ICP score ${lead.score.score}`, ro: `Scor ICP ${lead.score.score}` }, at: ago(d, 9, 12) });
    if (lead.stage === "contacts_found") out.push({ from: "qualified", to: "contacts_found", reason: { en: "Administrators from the registry", ro: "Administratori din listafirme" }, at: ago(Math.max(0, d - 1), 14, 30) });
  }
  return out;
}

function History({ lead }: { lead: Lead }) {
  const { t, lang } = useI18n();
  return (
    <ol className={cn(cardClass, "divide-y divide-[var(--color-ink-200)]")}>
      {stageHistory(lead).map((h, i) => (
        <li key={i} className="flex items-center justify-between gap-3 px-5 py-3">
          <div className="text-[13px]">
            <span className="text-[var(--color-ink-500)]">{h.from ? stageText(h.from, lang) : "·"}</span>
            <span className="text-[var(--color-ink-500)]"> → </span>
            <span className="font-medium text-[var(--color-ink-900)]">{stageText(h.to, lang)}</span>
            {h.reason ? <span className="text-[var(--color-ink-500)]"> · {t(h.reason)}</span> : null}
          </div>
          <span className="shrink-0 font-mono text-[11px] text-[var(--color-ink-500)]">{fmtDateTime(h.at, lang)}</span>
        </li>
      ))}
    </ol>
  );
}

