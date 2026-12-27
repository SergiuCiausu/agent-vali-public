import { useMemo, useState } from "react";
import { Search, SearchX } from "lucide-react";
import { EmptyState, SectionHeader, StatusPill } from "@agent-vali/ui";
import type { Tier } from "@prospect/core/icp_score";
import { useI18n } from "../i18n";
import { href } from "../router";
import { money, num } from "../format";
import { Field, Panel, Score, selectClass } from "../components/ui";
import { CAEN_GROUPS, COUNTIES } from "../data/mock";
import { LEADS, matchesPreset, PRESETS, tierOrder } from "../data/pipeline";
import { STAGE, stageTone, tierLabel, tierTone } from "../labels";

const SIZE_BANDS = [
  { key: "10-49", min: 10, max: 49 },
  { key: "50-249", min: 50, max: 249 },
  { key: "250+", min: 250, max: Infinity },
];
type Sort = "score" | "turnover" | "employees" | "name";

export function Leads() {
  const { t, lang } = useI18n();
  const [preset, setPreset] = useState("");
  const [group, setGroup] = useState("");
  const [county, setCounty] = useState("");
  const [size, setSize] = useState("");
  const [tier, setTier] = useState<"" | Tier | "rejected">("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("score");

  const groups = useMemo(() => CAEN_GROUPS.filter((g) => LEADS.some((l) => l.caenGroup === g.key)), []);
  const counties = useMemo(() => [...new Set(LEADS.map((l) => l.county))].sort((a, b) => (COUNTIES[a] ?? a).localeCompare(COUNTIES[b] ?? b)), []);

  const rows = useMemo(() => {
    const p = PRESETS.find((x) => x.key === preset);
    const band = SIZE_BANDS.find((b) => b.key === size);
    const needle = q.trim().toLowerCase();
    const list = LEADS.filter(
      (l) =>
        (!p || matchesPreset(l, p)) &&
        (!group || l.caenGroup === group) &&
        (!county || l.county === county) &&
        (!band || (l.employees >= band.min && l.employees <= band.max)) &&
        (!tier || (tier === "rejected" ? l.score.rejected : !l.score.rejected && l.score.tier === tier)) &&
        (!needle || l.name.toLowerCase().includes(needle) || l.cui.includes(needle)),
    );
    const key: Record<Sort, (a: (typeof LEADS)[number], b: (typeof LEADS)[number]) => number> = {
      score: (a, b) => b.score.score - a.score.score,
      turnover: (a, b) => b.years.at(-1)!.turnover - a.years.at(-1)!.turnover,
      employees: (a, b) => b.employees - a.employees,
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return [...list].sort(key[sort]);
  }, [preset, group, county, size, tier, q, sort]);

  const reset = () => {
    setPreset("");
    setGroup("");
    setCounty("");
    setSize("");
    setTier("");
    setQ("");
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow={t({ en: "Lead discovery", ro: "Descoperire leaduri" })}
        title={t({ en: "Leads", ro: "Leaduri" })}
        meta={t({ en: `${rows.length} of ${LEADS.length} companies`, ro: `${rows.length} din ${LEADS.length} firme` })}
      />

      <Panel>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-7">
          <div className="col-span-2 md:col-span-3 lg:col-span-2">
            <Field label={t({ en: "Search", ro: "Caută" })}>
              <span className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-[var(--color-ink-400)]" aria-hidden />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t({ en: "Name or CUI", ro: "Nume sau CUI" })}
                  className={`${selectClass} pl-8`}
                  type="search"
                />
              </span>
            </Field>
          </div>
          <Field label={t({ en: "ICP filter", ro: "Filtru ICP" })}>
            <select className={selectClass} value={preset} onChange={(e) => setPreset(e.target.value)}>
              <option value="">{t({ en: "None", ro: "Niciunul" })}</option>
              {PRESETS.map((p) => (
                <option key={p.key} value={p.key}>
                  {t(p.label)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t({ en: "Industry (CAEN)", ro: "Industrie (CAEN)" })}>
            <select className={selectClass} value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="">{t({ en: "All", ro: "Toate" })}</option>
              {groups.map((g) => (
                <option key={g.key} value={g.key}>
                  {lang === "ro" ? g.name_ro : g.name_en}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t({ en: "County", ro: "Județ" })}>
            <select className={selectClass} value={county} onChange={(e) => setCounty(e.target.value)}>
              <option value="">{t({ en: "All", ro: "Toate" })}</option>
              {counties.map((c) => (
                <option key={c} value={c}>
                  {COUNTIES[c] ?? c}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t({ en: "Employees", ro: "Angajați" })}>
            <select className={selectClass} value={size} onChange={(e) => setSize(e.target.value)}>
              <option value="">{t({ en: "Any", ro: "Oricâți" })}</option>
              {SIZE_BANDS.map((b) => (
                <option key={b.key} value={b.key}>
                  {b.key}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t({ en: "Tier", ro: "Categorie" })}>
            <select className={selectClass} value={tier} onChange={(e) => setTier(e.target.value as typeof tier)}>
              <option value="">{t({ en: "All", ro: "Toate" })}</option>
              {tierOrder.map((k) => (
                <option key={k} value={k}>
                  {tierLabel(k, lang)}
                </option>
              ))}
              <option value="rejected">{t(STAGE.rejected)}</option>
            </select>
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-ink-100)] pt-3">
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor="sort" className="whitespace-nowrap text-[var(--color-ink-500)]">
              {t({ en: "Sort by", ro: "Ordonează după" })}
            </label>
            <select id="sort" className={`${selectClass} w-auto`} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="score">{t({ en: "ICP score", ro: "Scor ICP" })}</option>
              <option value="turnover">{t({ en: "Turnover", ro: "Cifră de afaceri" })}</option>
              <option value="employees">{t({ en: "Employees", ro: "Angajați" })}</option>
              <option value="name">{t({ en: "Name", ro: "Nume" })}</option>
            </select>
          </div>
          {preset && (
            <p className="text-xs text-[var(--color-ink-500)]">
              {t({ en: "The ICP filter runs the real discovery matcher (filter_template.ts) on each row.", ro: "Filtrul ICP rulează pe fiecare rând potrivirea reală din descoperire (filter_template.ts)." })}
            </p>
          )}
        </div>
      </Panel>

      <Panel bodyClassName="p-0">
        {rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={SearchX}
              title={t({ en: "No company matches", ro: "Nicio firmă nu se potrivește" })}
              description={t({ en: "Loosen a filter or clear them all.", ro: "Relaxați un filtru sau ștergeți-le pe toate." })}
              action={
                <button onClick={reset} className="text-sm font-medium text-[var(--color-brand-700)] hover:underline">
                  {t({ en: "Clear filters", ro: "Șterge filtrele" })}
                </button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[46rem] text-sm">
              <thead className="text-left text-xs text-[var(--color-ink-500)]">
                <tr className="border-b border-[var(--color-ink-100)]">
                  <th className="w-14 px-4 py-2 font-normal">{t({ en: "Score", ro: "Scor" })}</th>
                  <th className="px-2 py-2 font-normal">{t({ en: "Company", ro: "Firmă" })}</th>
                  <th className="px-2 py-2 font-normal">{t({ en: "County", ro: "Județ" })}</th>
                  <th className="px-2 py-2 text-right font-normal">{t({ en: "Employees", ro: "Angajați" })}</th>
                  <th className="px-2 py-2 text-right font-normal">{t({ en: "Turnover", ro: "Cifră afaceri" })}</th>
                  <th className="px-2 py-2 font-normal">{t({ en: "Tier", ro: "Categorie" })}</th>
                  <th className="px-4 py-2 font-normal">{t({ en: "Stage", ro: "Etapă" })}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.id} className="group border-b border-[var(--color-ink-100)] last:border-0 hover:bg-[var(--color-ink-50)]">
                    <td className="px-4 py-2">
                      <Score value={l.score.score} />
                    </td>
                    <td className="max-w-[18rem] px-2 py-2">
                      <a href={href.lead(l.id)} className="block truncate font-medium text-[var(--color-ink-900)] group-hover:text-[var(--color-brand-700)] hover:underline">
                        {l.name}
                      </a>
                      <div className="truncate font-mono text-xs text-[var(--color-ink-500)]">
                        CUI {l.cui} · CAEN {l.caen}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-[var(--color-ink-700)]">{COUNTIES[l.county] ?? l.county}</td>
                    <td className="tabular px-2 py-2 text-right">{num(l.employees, lang)}</td>
                    <td className="tabular px-2 py-2 text-right">{money(l.years.at(-1)!.turnover, lang, true)}</td>
                    <td className="px-2 py-2">
                      {l.score.rejected ? <span className="text-xs text-[var(--color-ink-400)]">—</span> : <StatusPill tone={tierTone[l.score.tier]}>{tierLabel(l.score.tier, lang)}</StatusPill>}
                    </td>
                    <td className="px-4 py-2">
                      <StatusPill tone={stageTone[l.stage]}>{t(STAGE[l.stage])}</StatusPill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
