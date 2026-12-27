import { ArrowLeft, BriefcaseBusiness, Check, Landmark, Minus, UserRoundSearch } from "lucide-react";
import { EmptyState, StatusPill } from "@agent-vali/ui";
import { emailCandidates } from "@prospect/core/cs_names";
import { useI18n, type Bi } from "../i18n";
import { href } from "../router";
import { daysAgo, money, num, pct } from "../format";
import { FinChart } from "../components/fin-chart";
import { BarRow, Panel, Score, Tabs } from "../components/ui";
import { CAEN_GROUPS } from "../data/mock";
import { jobMatch, leadById, QUALIFICATION, type Lead } from "../data/pipeline";
import { CONTACT_SOURCE, EMAIL_STATUS, REASON, ROLE, SOURCE, STAGE, stageTone, tierLabel, tierTone } from "../labels";

type TabKey = "overview" | "contacts" | "jobs" | "procurement";

export function LeadPage({ id, tab }: { id: string; tab: string }) {
  const { t, lang } = useI18n();
  const lead = leadById(id);
  if (!lead) {
    return (
      <EmptyState
        icon={UserRoundSearch}
        title={t({ en: "Lead not found", ro: "Leadul nu există" })}
        description={t({ en: "It may have been an old link.", ro: "Poate a fost un link vechi." })}
        action={
          <a href={href.leads} className="text-sm font-medium text-[var(--color-brand-700)] hover:underline">
            {t({ en: "Back to leads", ro: "Înapoi la leaduri" })}
          </a>
        }
      />
    );
  }
  const current: TabKey = (["overview", "contacts", "jobs", "procurement"] as const).includes(tab as TabKey) ? (tab as TabKey) : "overview";
  const group = CAEN_GROUPS.find((g) => g.key === lead.caenGroup);
  const last = lead.years.at(-1)!;

  return (
    <div className="space-y-5">
      <a href={href.leads} className="inline-flex items-center gap-1 text-sm text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]">
        <ArrowLeft className="size-4" aria-hidden /> {t({ en: "Leads", ro: "Leaduri" })}
      </a>

      <header className="flex flex-wrap items-start gap-4">
        <Score value={lead.score.score} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold tracking-tight break-words">{lead.name}</h1>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--color-ink-500)]">
            <span className="font-mono">CUI {lead.cui}</span>
            <span>
              CAEN {lead.caen} · {group ? (lang === "ro" ? group.name_ro : group.name_en) : ""}
            </span>
            <span>
              {lead.city}
            </span>
            <span>{lead.domain}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {!lead.score.rejected && <StatusPill tone={tierTone[lead.score.tier]}>{tierLabel(lead.score.tier, lang)}</StatusPill>}
            <StatusPill tone={stageTone[lead.stage]}>{t(STAGE[lead.stage])}</StatusPill>
            <StatusPill>{`${t({ en: "Source", ro: "Sursă" })}: ${t(SOURCE[lead.source])}`}</StatusPill>
          </div>
        </div>
        <dl className="grid w-full grid-cols-3 gap-2 text-sm sm:w-auto">
          {[
            [t({ en: "Employees", ro: "Angajați" }), num(lead.employees, lang)],
            [t({ en: `Turnover ${last.year}`, ro: `Cifră ${last.year}` }), money(last.turnover, lang, true)],
            [t({ en: "Net result", ro: "Rezultat net" }), money(last.profit, lang, true)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-[var(--radius-md)] bg-[var(--color-surface)] px-3 py-2 shadow-[var(--shadow-sm)]">
              <dt className="text-xs text-[var(--color-ink-500)]">{k}</dt>
              <dd className="tabular font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </header>

      <Tabs<TabKey>
        label={t({ en: "Lead sections", ro: "Secțiunile leadului" })}
        value={current}
        onChange={(k) => (window.location.hash = href.lead(lead.id, k))}
        tabs={[
          { key: "overview", label: t({ en: "Overview", ro: "Rezumat" }) },
          { key: "contacts", label: t({ en: "Contacts", ro: "Contacte" }), count: lead.contacts.length },
          { key: "jobs", label: t({ en: "Job ads", ro: "Angajări" }), count: lead.jobs.length },
          { key: "procurement", label: t({ en: "Public procurement", ro: "Achiziții publice" }), count: lead.procurement.length },
        ]}
      />

      <div role="tabpanel" className="animate-fade-up" key={current}>
        {current === "overview" && <Overview lead={lead} />}
        {current === "contacts" && <Contacts lead={lead} />}
        {current === "jobs" && <Jobs lead={lead} />}
        {current === "procurement" && <Procurement lead={lead} />}
      </div>
    </div>
  );
}

const SCORING_ORDER = [
  "industry_match", "size_in_range", "location_match", "title_match", "seniority_match", "department_match",
  "hiring_signal", "verified_role_inbox", "revenue_growth", "profitable", "investing", "keyword_match",
] as const;

function Overview({ lead }: { lead: Lead }) {
  const { t, lang } = useI18n();
  const weights = QUALIFICATION.scoring as Record<string, number | undefined>;
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <Panel
        title={t({ en: "Why this score", ro: "De ce acest scor" })}
        meta={t({ en: "icp_score.ts, live", ro: "icp_score.ts, calculat acum" })}
        className="lg:col-span-2"
      >
        {lead.score.rejected ? (
          <div>
            <p className="text-sm text-[var(--color-ink-700)]">{t({ en: "Rejected by a hard rule, so it scores 0:", ro: "Respins de o regulă fixă, deci scorul e 0:" })}</p>
            <ul className="mt-3 space-y-2">
              {lead.score.reasons.map((r) => (
                <li key={r} className="flex items-center gap-2 text-sm">
                  <StatusPill tone="danger">{t(REASON[r] ?? { en: r, ro: r })}</StatusPill>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {SCORING_ORDER.map((k) => {
              const got = lead.score.points[k] ?? 0;
              return (
                <li key={k} className="flex items-center gap-2 text-sm">
                  {got ? <Check className="size-4 shrink-0 text-[var(--color-ok)]" aria-hidden /> : <Minus className="size-4 shrink-0 text-[var(--color-ink-300)]" aria-hidden />}
                  <span className={got ? "flex-1 text-[var(--color-ink-900)]" : "flex-1 text-[var(--color-ink-400)]"}>{t(REASON[k] ?? { en: k, ro: k })}</span>
                  <span className={got ? "tabular font-medium" : "tabular text-[var(--color-ink-400)]"}>
                    {got ? `+${got}` : `0/${weights[k] ?? 0}`}
                  </span>
                </li>
              );
            })}
            <li className="mt-2 flex justify-between border-t border-[var(--color-ink-100)] pt-2 text-sm font-semibold">
              <span>{t({ en: "Total", ro: "Total" })}</span>
              <span className="tabular">{lead.score.score}</span>
            </li>
          </ul>
        )}
      </Panel>
      <div className="space-y-6 lg:col-span-3">
        <Panel title={t({ en: "Filed financials", ro: "Bilanțuri depuse" })} meta={t({ en: `${lead.years.length} years, made up`, ro: `${lead.years.length} ani, inventați` })}>
          <FinChart years={lead.years} />
        </Panel>
        <Panel title={t({ en: "Signals the scorer read", ro: "Semnalele citite de scor" })}>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
            <Signal label={{ en: "Turnover trend", ro: "Evoluția cifrei" }} value={lead.fin?.turnover_growth_pct != null ? `${lead.fin.turnover_growth_pct > 0 ? "+" : ""}${pct(lead.fin.turnover_growth_pct / 100, lang)}` : "—"} />
            <Signal label={{ en: "Fixed assets trend", ro: "Evoluția activelor fixe" }} value={lead.fin?.fixed_assets_growth_pct != null ? `${lead.fin.fixed_assets_growth_pct > 0 ? "+" : ""}${pct(lead.fin.fixed_assets_growth_pct / 100, lang)}` : "—"} />
            <Signal label={{ en: "Discovery facts", ro: "Fapte din descoperire" }} value={lead.facts.length ? String(lead.facts.length) : "—"} />
          </dl>
          {lead.paidLookup && (
            <p className="mt-4 rounded-[var(--radius-sm)] bg-[var(--color-brand-50)] px-3 py-2 text-xs text-[var(--color-brand-800)]">
              {t({ en: "Passed every free filter, so one paid registry credit was spent on it for administrators and website.", ro: "A trecut toate filtrele gratuite, așa că s-a folosit un credit plătit pentru administratori și site." })}
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}

function Signal({ label, value }: { label: Bi; value: string }) {
  const { t } = useI18n();
  return (
    <div className="rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] px-3 py-2">
      <dt className="text-xs text-[var(--color-ink-500)]">{t(label)}</dt>
      <dd className="tabular mt-0.5 font-semibold">{value}</dd>
    </div>
  );
}

function Contacts({ lead }: { lead: Lead }) {
  const { t, lang } = useI18n();
  if (!lead.contacts.length) {
    return (
      <EmptyState
        icon={UserRoundSearch}
        title={t({ en: "No contacts yet", ro: "Încă nu sunt contacte" })}
        description={t({ en: "Contact discovery runs only on leads that pass the free filters.", ro: "Căutarea de contacte rulează doar pe leadurile care trec filtrele gratuite." })}
      />
    );
  }
  return (
    <Panel bodyClassName="p-0">
      <ul className="divide-y divide-[var(--color-ink-100)]">
        {lead.contacts.map((c) => {
          const st = EMAIL_STATUS[c.emailStatus];
          const guesses = c.source === "email_pattern" ? emailCandidates(c.name, lead.domain, 3) : [];
          return (
            <li key={c.id} className="grid gap-3 px-4 py-3 sm:grid-cols-[1fr_1fr_9rem] sm:items-center">
              <div className="min-w-0">
                <div className="font-medium">{c.kind === "role_inbox" ? t({ en: "Department inbox", ro: "Adresă de departament" }) : c.name}</div>
                <div className="text-xs text-[var(--color-ink-500)]">
                  {c.kind === "role_inbox" ? t(ROLE[c.roleGroup] ?? { en: c.title, ro: c.title }) : `${c.title} · ${t(ROLE[c.roleGroup] ?? { en: c.roleGroup, ro: c.roleGroup })}`}
                </div>
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-mono text-xs">{c.email}</span>
                  <StatusPill tone={st.tone}>{t(st.label)}</StatusPill>
                </div>
                <div className="mt-0.5 text-xs text-[var(--color-ink-500)]">
                  {t(CONTACT_SOURCE[c.source])}
                  {guesses.length > 1 && <> · {t({ en: "other guesses", ro: "alte variante" })}: {guesses.slice(1).join(", ")}</>}
                </div>
              </div>
              <BarRow label={t({ en: "Confidence", ro: "Încredere" })} value={pct(c.confidence, lang)} ratio={c.confidence} color={c.confidence >= 0.8 ? "var(--color-ok)" : "var(--color-brand-300)"} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

const MATCH: Record<string, { label: Bi; tone: "ok" | "warn" | "neutral" | "danger" }> = {
  legal_name: { label: { en: "Same company", ro: "Aceeași firmă" }, tone: "ok" },
  name_fuzzy: { label: { en: "To check", ro: "De verificat" }, tone: "warn" },
  agency: { label: { en: "Staffing agency", ro: "Agenție de recrutare" }, tone: "neutral" },
  none: { label: { en: "Not this company", ro: "Altă firmă" }, tone: "danger" },
};
const JOB_SOURCE: Record<string, Bi> = {
  board: { en: "Job board", ro: "Site de joburi" },
  ats: { en: "Careers page", ro: "Pagina de cariere" },
  registry: { en: "Public job registry", ro: "Registru public de locuri de muncă" },
};

function Jobs({ lead }: { lead: Lead }) {
  const { t, lang } = useI18n();
  if (!lead.jobs.length) {
    return <EmptyState icon={BriefcaseBusiness} title={t({ en: "No open job ads", ro: "Niciun anunț activ" })} description={t({ en: "Hiring for maintenance or production adds points to the score.", ro: "Angajările la mentenanță sau producție adaugă puncte la scor." })} />;
  }
  return (
    <Panel title={t({ en: "Job ads that name this employer", ro: "Anunțuri care numesc acest angajator" })} meta={t({ en: "matched with job_postings.ts", ro: "potrivite cu job_postings.ts" })} bodyClassName="p-0">
      <ul className="divide-y divide-[var(--color-ink-100)]">
        {lead.jobs.map((j) => {
          const m = MATCH[jobMatch(lead, j.employer, j.city) ?? "none"]!;
          return (
            <li key={j.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{j.title}</div>
                <div className="text-xs text-[var(--color-ink-500)]">
                  {t({ en: "Posted as", ro: "Publicat ca" })} “{j.employer}” · {t(JOB_SOURCE[j.source]!)} · {daysAgo(j.daysAgo, lang)}
                </div>
              </div>
              <StatusPill tone={m.tone}>{t(m.label)}</StatusPill>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

const PROCEDURE: Record<string, Bi> = {
  direct: { en: "Direct award", ro: "Achiziție directă" },
  open: { en: "Open tender", ro: "Licitație deschisă" },
  simplified: { en: "Simplified", ro: "Procedură simplificată" },
};

function Procurement({ lead }: { lead: Lead }) {
  const { t, lang } = useI18n();
  if (!lead.procurement.length) {
    return <EmptyState icon={Landmark} title={t({ en: "No public contracts", ro: "Niciun contract public" })} description={t({ en: "Public procurement shows what a company sells and to whom.", ro: "Achizițiile publice arată ce vinde firma și cui." })} />;
  }
  return (
    <Panel bodyClassName="p-0">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="text-left text-xs text-[var(--color-ink-500)]">
            <tr className="border-b border-[var(--color-ink-100)]">
              <th className="px-4 py-2 font-normal">{t({ en: "Contract", ro: "Contract" })}</th>
              <th className="px-2 py-2 font-normal">{t({ en: "Buyer", ro: "Autoritate" })}</th>
              <th className="px-2 py-2 text-right font-normal">{t({ en: "Value", ro: "Valoare" })}</th>
              <th className="px-4 py-2 text-right font-normal">{t({ en: "Year", ro: "An" })}</th>
            </tr>
          </thead>
          <tbody>
            {lead.procurement.map((p) => (
              <tr key={p.id} className="border-b border-[var(--color-ink-100)] last:border-0">
                <td className="px-4 py-2.5">
                  <div className="font-medium">{t(p.object)}</div>
                  <div className="text-xs text-[var(--color-ink-500)]">{t(PROCEDURE[p.procedure]!)}</div>
                </td>
                <td className="px-2 py-2.5 text-[var(--color-ink-700)]">{p.authority}</td>
                <td className="tabular px-2 py-2.5 text-right">{money(p.valueRon, lang, true)}</td>
                <td className="tabular px-4 py-2.5 text-right">{p.year}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
