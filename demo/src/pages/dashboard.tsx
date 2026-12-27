import { ArrowRight } from "lucide-react";
import { SectionHeader, SegmentedProgress, StatusPill } from "@agent-vali/ui";
import { useI18n } from "../i18n";
import { href } from "../router";
import { daysAgo, dollars, duration, num, pct } from "../format";
import { BarRow, Kpi, Panel, Score } from "../components/ui";
import { RUNS, SEARCH_QUOTA, SPENT_TODAY } from "../data/mock";
import { BUDGET_USE, BUDGETS, LEADS, PRESETS, tierCounts, tierOrder } from "../data/pipeline";
import { STAGE, stageTone, tierColor, tierLabel } from "../labels";

const MFP_ROWS = 48_210;

export function Dashboard() {
  const { t, lang } = useI18n();
  const active = LEADS.filter((l) => !l.inactive);
  const passed = LEADS.filter((l) => !l.score.rejected);
  const paid = LEADS.filter((l) => l.paidLookup);
  const withContacts = LEADS.filter((l) => l.stage === "contacts_found");
  const people = LEADS.reduce((n, l) => n + l.contacts.filter((c) => c.kind === "person").length, 0);
  const tiers = tierCounts(LEADS);
  const hot = LEADS.filter((l) => !l.score.rejected && l.score.tier === "hot").slice(0, 6);

  const funnel = [
    { label: t({ en: "MFP filings scanned", ro: "Bilanțuri MFP citite" }), n: MFP_ROWS, free: true, note: t({ en: "Open data from data.gov.ro, one row per company", ro: "Date deschise de pe data.gov.ro, un rând pe firmă" }) },
    { label: t({ en: "Match CAEN, size and turnover", ro: "Potrivire CAEN, mărime și cifră de afaceri" }), n: LEADS.length, free: true },
    { label: t({ en: "Active at ANAF", ro: "Active la ANAF" }), n: active.length, free: true },
    { label: t({ en: "Pass the ICP rules", ro: "Trec regulile ICP" }), n: passed.length, free: true },
    { label: t({ en: "Paid registry lookup", ro: "Căutare plătită în registru" }), n: paid.length, free: false },
    { label: t({ en: "Contacts found", ro: "Cu contacte găsite" }), n: withContacts.length, free: false },
  ];

  const buckets = Array.from({ length: 10 }, (_, i) => passed.filter((l) => Math.min(9, Math.floor(l.score.score / 14)) === i).length);
  const maxBucket = Math.max(...buckets, 1);

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={t({ en: "Lead discovery", ro: "Descoperire leaduri" })}
        title={t({ en: "Pipeline overview", ro: "Situația pipeline-ului" })}
        meta={t({ en: "Free sources first, paid lookups only for companies that pass every free filter.", ro: "Întâi sursele gratuite; căutări plătite doar pentru firmele care trec toate filtrele gratuite." })}
        actions={
          <a href={href.run} className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-brand-500)] px-3 text-sm font-medium text-white hover:bg-[var(--color-brand-600)]">
            {t({ en: "Run discovery", ro: "Rulează descoperirea" })} <ArrowRight className="size-4" aria-hidden />
          </a>
        }
      />

      <nav aria-label={t({ en: "More of Agent Vali", ro: "Mai mult din Agent Vali" })} className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs text-[var(--color-ink-500)]">{t({ en: "More of Agent Vali:", ro: "Mai mult din Agent Vali:" })}</span>
        {[
          { h: href.quotes, l: { en: "Supplier quotes", ro: "Oferte furnizori" } },
          { h: href.offer, l: { en: "Client offer", ro: "Oferta către client" } },
          { h: href.orders, l: { en: "Orders & delivery", ro: "Comenzi și livrări" } },
          { h: href.voice, l: { en: "Voice commands", ro: "Comenzi vocale" } },
          { h: href.monitor, l: { en: "AI monitor", ro: "Monitor AI" } },
        ].map((x) => (
          <a key={x.h} href={x.h} className="rounded-full border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 py-1 text-[var(--color-ink-700)] hover:border-[var(--color-brand-500)] hover:text-[var(--color-ink-900)]">
            {t(x.l)}
          </a>
        ))}
      </nav>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t({ en: "Leads in pipeline", ro: "Leaduri în pipeline" })} value={num(passed.length, lang)} note={t({ en: `${LEADS.length - passed.length} rejected by the rules`, ro: `${LEADS.length - passed.length} respinse de reguli` })} />
        <Kpi label={t({ en: "Hot leads", ro: "Leaduri fierbinți" })} value={num(tiers.hot, lang)} note={t({ en: "Score 80 or more", ro: "Scor de cel puțin 80" })} />
        <Kpi label={t({ en: "People found", ro: "Persoane găsite" })} value={num(people, lang)} note={t({ en: `at ${withContacts.length} companies`, ro: `la ${withContacts.length} firme` })} />
        <Kpi label={t({ en: "Paid credits today", ro: "Credite plătite azi" })} value={`${SPENT_TODAY.listafirme}/${BUDGETS.listafirme_credits}`} note={t({ en: "Daily cap, enforced in code", ro: "Plafon zilnic, verificat în cod" })} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Panel title={t({ en: "Discovery funnel", ro: "Pâlnia de descoperire" })} meta={t({ en: "last 60 days", ro: "ultimele 60 de zile" })} className="lg:col-span-3">
          <ol className="space-y-4">
            {funnel.map((f, i) => (
              <li key={f.label} className="flex gap-3">
                <span className="tabular mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-[var(--color-ink-100)] text-xs font-medium text-[var(--color-ink-700)]">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <BarRow
                    label={f.label}
                    value={num(f.n, lang)}
                    ratio={i === 0 ? 1 : f.n / LEADS.length}
                    color={f.free ? "var(--color-ink-400)" : "var(--color-brand-500)"}
                    {...(f.note ? { sub: f.note } : {})}
                  />
                </div>
                <span className="mt-0.5 w-12 shrink-0 text-right">
                  <span className={f.free ? "text-xs text-[var(--color-ok)]" : "text-xs font-medium text-[var(--color-brand-700)]"}>{f.free ? t({ en: "free", ro: "gratuit" }) : t({ en: "paid", ro: "plătit" })}</span>
                </span>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel title={t({ en: "ICP tiers", ro: "Categorii ICP" })} meta={t({ en: `${passed.length} scored`, ro: `${passed.length} punctate` })} className="lg:col-span-2">
          <SegmentedProgress
            label={t({ en: "Leads by tier", ro: "Leaduri pe categorii" })}
            total={passed.length}
            segments={tierOrder.map((k) => ({ value: tiers[k], color: tierColor[k], label: tierLabel(k, lang) }))}
          />
          <ul className="mt-4 grid grid-cols-2 gap-2 text-sm">
            {tierOrder.map((k) => (
              <li key={k} className="flex items-center justify-between rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] px-3 py-2">
                <span className="flex items-center gap-2 text-[var(--color-ink-700)]">
                  <span className="size-2.5 rounded-full" style={{ background: tierColor[k] }} aria-hidden /> {tierLabel(k, lang)}
                </span>
                <span className="tabular font-medium">{tiers[k]}</span>
              </li>
            ))}
          </ul>
          <div className="mt-5">
            <div className="mb-2 text-xs text-[var(--color-ink-500)]">{t({ en: "Score distribution", ro: "Distribuția scorurilor" })}</div>
            <div className="flex h-24 items-end gap-1" role="img" aria-label={t({ en: "Histogram of ICP scores, 0 to 140", ro: "Histograma scorurilor ICP, 0–140" })}>
              {buckets.map((b, i) => (
                <div key={i} className="flex-1 rounded-t-[3px]" style={{ height: `${Math.max(4, (b / maxBucket) * 100)}%`, background: i * 14 >= 80 ? "var(--color-brand-500)" : i * 14 >= 50 ? "var(--color-brand-300)" : "var(--color-ink-200)" }} title={`${i * 14}–${i * 14 + 13}: ${b}`} />
              ))}
            </div>
            <div className="tabular mt-1 flex justify-between text-[11px] text-[var(--color-ink-400)]">
              <span>0</span>
              <span>70</span>
              <span>140</span>
            </div>
          </div>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Panel title={t({ en: "Recent discovery runs", ro: "Rulări recente" })} className="lg:col-span-3" bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="text-left text-xs text-[var(--color-ink-500)]">
                <tr className="border-b border-[var(--color-ink-100)]">
                  <th className="px-4 py-2 font-normal">{t({ en: "Filter", ro: "Filtru" })}</th>
                  <th className="px-2 py-2 text-right font-normal">{t({ en: "Matched", ro: "Potrivite" })}</th>
                  <th className="px-2 py-2 text-right font-normal">{t({ en: "Paid", ro: "Plătite" })}</th>
                  <th className="px-2 py-2 text-right font-normal">{t({ en: "Contacts", ro: "Contacte" })}</th>
                  <th className="px-4 py-2 text-right font-normal">{t({ en: "When", ro: "Când" })}</th>
                </tr>
              </thead>
              <tbody>
                {RUNS.map((r) => (
                  <tr key={r.id} className="border-b border-[var(--color-ink-100)] last:border-0">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-[var(--color-ink-900)]">{t(PRESETS.find((p) => p.key === r.preset)?.label ?? { en: r.preset, ro: r.preset })}</div>
                      <div className="text-xs text-[var(--color-ink-500)]">
                        {duration(r.durationS, lang)}
                        {r.status === "partial" && <> · {t({ en: "stopped at the daily cap", ro: "oprită la plafonul zilnic" })}</>}
                      </div>
                    </td>
                    <td className="tabular px-2 py-2.5 text-right">{num(r.matched, lang)}</td>
                    <td className="tabular px-2 py-2.5 text-right">{r.paidCredits}</td>
                    <td className="tabular px-2 py-2.5 text-right">{r.contacts}</td>
                    <td className="px-4 py-2.5 text-right text-[var(--color-ink-500)]">{daysAgo(r.daysAgo, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={t({ en: "Spend and quota today", ro: "Costuri și cote azi" })} className="lg:col-span-2">
          <div className="space-y-4">
            <BarRow label="Claude" value={`${dollars(SPENT_TODAY.claude, lang)} / ${dollars(BUDGETS.claude_usd, lang)}`} ratio={BUDGET_USE.claude} />
            <BarRow label={t({ en: "Web search", ro: "Căutare web" })} value={`${dollars(SPENT_TODAY.serper, lang)} / ${dollars(BUDGETS.serper_usd, lang)}`} ratio={BUDGET_USE.serper} />
            <BarRow label={t({ en: "Registry credits", ro: "Credite listafirme" })} value={`${SPENT_TODAY.listafirme} / ${BUDGETS.listafirme_credits}`} ratio={BUDGET_USE.listafirme} />
            <div className="border-t border-[var(--color-ink-100)] pt-4">
              <div className="mb-3 text-xs text-[var(--color-ink-500)]">{t({ en: "Free search pools, this month", ro: "Căutări gratuite, luna aceasta" })}</div>
              <div className="space-y-3">
                {SEARCH_QUOTA.map((q) => (
                  <BarRow key={q.engine} label={q.engine} value={`${num(q.used, lang)} / ${num(q.cap, lang)}`} ratio={q.used / q.cap} color="var(--color-ink-400)" sub={pct(q.used / q.cap, lang)} />
                ))}
              </div>
            </div>
          </div>
        </Panel>
      </div>

      <Panel
        title={t({ en: "Hot leads", ro: "Leaduri fierbinți" })}
        action={
          <a href={href.leads} className="font-medium text-[var(--color-brand-700)] hover:underline">
            {t({ en: "All leads", ro: "Toate leadurile" })}
          </a>
        }
        bodyClassName="p-0"
      >
        <ul className="divide-y divide-[var(--color-ink-100)]">
          {hot.map((l) => (
            <li key={l.id}>
              <a href={href.lead(l.id)} className="flex items-center gap-3 px-4 py-3 hover:bg-[var(--color-ink-50)]">
                <Score value={l.score.score} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{l.name}</div>
                  <div className="truncate text-xs text-[var(--color-ink-500)]">
                    {l.city} · {num(l.employees, lang)} {t({ en: "employees", ro: "angajați" })}
                  </div>
                </div>
                <StatusPill tone={stageTone[l.stage]} className="hidden sm:inline-flex">
                  {t(STAGE[l.stage])}
                </StatusPill>
              </a>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
