/**
 * Leaduri: mirrors the real /leads page (SectionHeader with the add-lead
 * buttons, the filter-template bar, the filter row, the profit legend and the
 * selectable list of LeadRows). Every filter runs on the mock data in the
 * browser; the filter template runs the real discovery matcher on each row.
 */
import { useEffect, useMemo, useState } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search, Star, X } from "lucide-react";
import { cn } from "@agent-vali/ui";
import { CAEN_DIVISIONS } from "@prospect/core/caen";
import { roCount } from "@prospect/core/ro_format";
import { ROLE_GROUP_LABELS } from "@prospect/core/role_groups";
import { useI18n, type Lang } from "../i18n";
import { href } from "../router";
import { CAEN_GROUPS, COUNTIES, type LeadSource } from "../data/mock";
import { LEADS, matchesPreset, PRESETS, type Lead, type Stage } from "../data/pipeline";
import { buttonClass, cardClass, Empty, hintClass, PageHeader, Pill, selectClass } from "../components/leads/kit";
import { FilterDropdown, type FilterOption } from "../components/leads/filter-dropdown";
import { LeadRow, ProfitLegend, sourceText, stageText, TierPill } from "../components/leads/lead-row";
import { setStars, useStars } from "../components/leads/favorites";

// --- filters ------------------------------------------------------------------------

const SIZE_BANDS = [
  { key: "1-9", min: 0, max: 9 },
  { key: "10-49", min: 10, max: 49 },
  { key: "50-249", min: 50, max: 249 },
  { key: "250+", min: 250, max: Infinity },
] as const;
const REVENUE_STEPS = [1_000_000, 5_000_000, 10_000_000, 50_000_000, 100_000_000];
const PROFIT_STEPS = [100_000, 500_000, 1_000_000, 5_000_000];
const STAGE_ORDER: Stage[] = ["discovered", "qualified", "contacts_found", "rejected"];

type Sort = "updated" | "favorites" | "name" | "revenue" | "profit" | "employees";
type Dir = "asc" | "desc";

interface Filters {
  q: string;
  fav: boolean;
  stages: string[];
  counties: string[];
  sizes: string[];
  caen: string[];
  revenue: string;
  profit: string;
  contacts: string;
  hiring: string;
  sources: string[];
  sort: Sort;
  dir: Dir | null;
}

const EMPTY: Filters = {
  q: "", fav: false, stages: [], counties: [], sizes: [], caen: [], revenue: "", profit: "", contacts: "", hiring: "", sources: [], sort: "updated", dir: null,
};

const activeCount = (f: Filters) =>
  [f.q.trim(), f.fav, f.stages.length, f.counties.length, f.sizes.length, f.caen.length, f.revenue, f.profit, f.contacts, f.hiring, f.sources.length].filter(Boolean).length;

const compactRon = (n: number, lang: Lang) => (lang === "ro" ? `${n >= 1e6 ? `${n / 1e6}M` : `${n / 1e3}K`} RON` : `RON ${n >= 1e6 ? `${n / 1e6}M` : `${n / 1e3}K`}`);

/** A job ad seen in the last 30 days counts as open. */
const openJobs = (l: Lead) => l.jobs.filter((j) => j.daysAgo <= 30);
const sizeBand = (n: number) => SIZE_BANDS.find((b) => n >= b.min && n <= b.max)!.key;
const people = (l: Lead) => l.contacts.length;

function matches(l: Lead, f: Filters, stars: Set<string>, template: string): boolean {
  const last = l.years.at(-1)!;
  const needle = f.q.trim().toLowerCase();
  if (needle && !(l.name.toLowerCase().includes(needle) || l.cui.includes(needle) || l.city.toLowerCase().includes(needle))) return false;
  if (f.fav && !stars.has(l.id)) return false;
  if (f.stages.length && !f.stages.includes(l.stage)) return false;
  if (f.counties.length && !f.counties.includes(l.county)) return false;
  if (f.sizes.length && !f.sizes.includes(sizeBand(l.employees))) return false;
  if (f.caen.length && !f.caen.includes(l.caen.slice(0, 2))) return false;
  if (f.revenue.startsWith("lt:") ? last.turnover >= Number(f.revenue.slice(3)) : f.revenue && last.turnover < Number(f.revenue)) return false;
  if (f.profit === "pos" ? last.profit <= 0 : f.profit === "loss" ? last.profit >= 0 : f.profit && last.profit < Number(f.profit)) return false;
  if (f.contacts === "yes" ? people(l) === 0 : f.contacts === "no" ? people(l) > 0 : false) return false;
  if (f.hiring) {
    const open = openJobs(l);
    if (f.hiring === "yes" ? open.length === 0 : f.hiring === "no" ? open.length > 0 : !open.some((j) => j.group === f.hiring)) return false;
  }
  if (f.sources.length && !f.sources.includes(l.source)) return false;
  if (template) {
    const p = PRESETS.find((x) => x.key === template);
    if (p && !matchesPreset(l, p)) return false;
  }
  return true;
}

function sorter(f: Filters, stars: Set<string>): (a: Lead, b: Lead) => number {
  const sign = f.dir === "asc" ? 1 : -1;
  const updated = (a: Lead, b: Lead) => a.discoveredDaysAgo - b.discoveredDaysAgo || a.name.localeCompare(b.name);
  switch (f.sort) {
    case "favorites":
      return (a, b) => Number(stars.has(b.id)) - Number(stars.has(a.id)) || updated(a, b);
    case "name":
      return (a, b) => (f.dir === "desc" ? -1 : 1) * a.name.localeCompare(b.name, "ro");
    case "revenue":
      return (a, b) => sign * (a.years.at(-1)!.turnover - b.years.at(-1)!.turnover);
    case "profit":
      return (a, b) => sign * (a.years.at(-1)!.profit - b.years.at(-1)!.profit);
    case "employees":
      return (a, b) => sign * (a.employees - b.employees);
    default:
      return updated;
  }
}

// --- page ---------------------------------------------------------------------------

export function Leads() {
  const { t, lang } = useI18n();
  const stars = useStars();
  const [f, setF] = useState<Filters>(EMPTY);
  const [q, setQ] = useState("");
  const [template, setTemplate] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const set = (patch: Partial<Filters>) => setF((cur) => ({ ...cur, ...patch }));

  // Debounced search, as on the real page.
  useEffect(() => {
    const id = window.setTimeout(() => setF((cur) => (cur.q === q ? cur : { ...cur, q })), 250);
    return () => window.clearTimeout(id);
  }, [q]);

  const rows = useMemo(() => LEADS.filter((l) => matches(l, f, stars, template)).sort(sorter(f, stars)), [f, stars, template]);
  const total = LEADS.length;
  const n = activeCount(f) + (template ? 1 : 0);
  const totalText = lang === "ro" ? roCount(total, "lead", "leaduri") : `${total} leads`;
  const subtitle = n > 0 ? t({ en: `${rows.length} of ${totalText}`, ro: `${rows.length} din ${totalText}` }) : totalText;

  const clearAll = () => {
    setQ("");
    setTemplate("");
    setF((cur) => ({ ...EMPTY, sort: cur.sort, dir: cur.dir }));
  };

  const demoOnly = (what: string) =>
    setNotice(t({ en: `${what}: adding leads is turned off in the demo. Try “Discover leads” to watch a discovery run.`, ro: `${what}: în demo nu se pot adăuga leaduri. Încercați „Descoperă leaduri” ca să urmăriți o rulare de descoperire.` }));

  return (
    <div className="max-w-[1200px]">
      <PageHeader
        title={t({ en: "Leads", ro: "Leaduri" })}
        subtitle={subtitle}
        actions={
          <>
            <button type="button" className={buttonClass("secondary", "sm")} onClick={() => demoOnly(t({ en: "Import file", ro: "Importă fișier" }))}>
              {t({ en: "Import file", ro: "Importă fișier" })}
            </button>
            <button type="button" className={buttonClass("secondary", "sm")} onClick={() => demoOnly(t({ en: "Add by tax ID", ro: "Adaugă după CUI" }))}>
              {t({ en: "Add by tax ID", ro: "Adaugă după CUI" })}
            </button>
            <a href={href.runs} className={buttonClass("primary", "sm")}>
              {t({ en: "Discover leads", ro: "Descoperă leaduri" })}
            </a>
          </>
        }
      />
      {notice ? (
        <p role="status" className="mt-3 flex items-start justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-canvas)] px-3 py-2 text-[12.5px] text-[var(--color-ink-700)]">
          {notice}
          <button type="button" aria-label={t({ en: "Close", ro: "Închide" })} onClick={() => setNotice(null)} className="cursor-pointer text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]">
            <X className="size-3.5" aria-hidden />
          </button>
        </p>
      ) : null}

      <TemplateBar value={template} onChange={setTemplate} />
      <FilterBar f={f} set={set} q={q} setQ={setQ} n={n} onClear={clearAll} stars={stars} />

      {rows.length === 0 ? (
        <Empty
          className="mt-4"
          title={t({ en: "No lead matches these filters", ro: "Niciun lead nu corespunde acestor filtre" })}
          description={t({ en: "Loosen or clear the filters to see more leads.", ro: "Relaxați sau ștergeți filtrele pentru a vedea mai multe leaduri." })}
          action={
            <button type="button" className={buttonClass("secondary", "sm")} onClick={clearAll}>
              {t({ en: "Clear filters", ro: "Șterge filtrele" })}
            </button>
          }
        />
      ) : (
        <>
          <ProfitLegend className="mt-4 -mb-2 md:justify-end" />
          <BulkList rows={rows} stars={stars} />
        </>
      )}
    </div>
  );
}

// --- template bar -------------------------------------------------------------------

function TemplateBar({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  const preset = PRESETS.find((p) => p.key === value);
  return (
    <div className="mt-6 grid gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px]">
        <label htmlFor="lead-filter-template" className="text-[12px] font-medium text-[var(--color-ink-700)]">
          {t({ en: "Filter template:", ro: "Șablon de filtre:" })}
        </label>
        <select id="lead-filter-template" className={cn(selectClass, "w-auto")} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t({ en: "None", ro: "Niciunul" })}</option>
          {PRESETS.map((p) => (
            <option key={p.key} value={p.key}>
              {t(p.label)}
            </option>
          ))}
        </select>
        {preset ? <Pill tone="brand">{t({ en: "Applied", ro: "Aplicat" })}</Pill> : null}
      </div>
      {preset ? (
        <p className={hintClass}>
          {t({
            en: "Each row is checked with the real discovery matcher (filter_template.ts) against this ICP preset: CAEN codes, size, turnover, profit and county.",
            ro: "Fiecare rând e verificat cu potrivirea reală din descoperire (filter_template.ts) față de acest șablon ICP: coduri CAEN, mărime, cifră de afaceri, profit și județ.",
          })}
        </p>
      ) : null}
    </div>
  );
}

// --- filter row ---------------------------------------------------------------------

function FilterBar({
  f, set, q, setQ, n, onClear, stars,
}: {
  f: Filters;
  set: (p: Partial<Filters>) => void;
  q: string;
  setQ: (v: string) => void;
  n: number;
  onClear: () => void;
  stars: Set<string>;
}) {
  const { t, lang } = useI18n();
  const facets = useMemo(() => {
    const count = <K extends string>(key: (l: Lead) => K) => LEADS.reduce<Record<string, number>>((m, l) => ((m[key(l)] = (m[key(l)] ?? 0) + 1), m), {});
    return {
      stages: count((l) => l.stage),
      counties: count((l) => l.county),
      sizes: count((l) => sizeBand(l.employees)),
      caen: count((l) => l.caen.slice(0, 2)),
      sources: count((l) => l.source),
      withContacts: LEADS.filter((l) => people(l) > 0).length,
      profitable: LEADS.filter((l) => l.years.at(-1)!.profit > 0).length,
      loss: LEADS.filter((l) => l.years.at(-1)!.profit < 0).length,
      hiringOpen: LEADS.filter((l) => openJobs(l).length > 0).length,
      hiringGroups: LEADS.reduce<Record<string, number>>((m, l) => {
        for (const g of new Set(openJobs(l).map((j) => j.group))) m[g] = (m[g] ?? 0) + 1;
        return m;
      }, {}),
    };
  }, []);

  const any = t({ en: "Any", ro: "Oricare" });
  const stageOpts: FilterOption[] = STAGE_ORDER.filter((s) => facets.stages[s]).map((s) => ({ value: s, label: stageText(s, lang), text: stageText(s, lang), count: facets.stages[s] }));
  const countyOpts: FilterOption[] = Object.keys(facets.counties)
    .sort((a, b) => (COUNTIES[a] ?? a).localeCompare(COUNTIES[b] ?? b, "ro"))
    .map((c) => ({ value: c, label: COUNTIES[c] ?? c, text: COUNTIES[c] ?? c, count: facets.counties[c] }));
  const sizeOpts: FilterOption[] = SIZE_BANDS.map((b) => ({ value: b.key, label: t({ en: `${b.key} employees`, ro: `${b.key} angajați` }), text: b.key, count: facets.sizes[b.key] ?? 0 }));
  const caenOpts: FilterOption[] = Object.keys(facets.caen)
    .sort()
    .map((d) => {
      const name = lang === "ro" ? CAEN_DIVISIONS[d] ?? "Altele" : CAEN_GROUPS.find((g) => g.prefixes.some((p) => p.startsWith(d)))?.name_en ?? "Other";
      return {
        value: d,
        text: `${d} ${name}`,
        label: (
          <>
            <span className="font-mono text-[12px] text-[var(--color-ink-500)]">{d}</span> {name}
          </>
        ),
        count: facets.caen[d],
      };
    });
  const revenueOpts: FilterOption[] = [
    { value: "", label: any },
    { value: "lt:1000000", label: `< ${compactRon(1_000_000, lang)}` },
    ...REVENUE_STEPS.map((v) => ({ value: String(v), label: `≥ ${compactRon(v, lang)}` })),
  ];
  const profitOpts: FilterOption[] = [
    { value: "", label: any },
    { value: "pos", label: t({ en: "Profitable", ro: "Profitabile" }), count: facets.profitable },
    { value: "loss", label: t({ en: "Loss-making", ro: "Pe pierdere" }), count: facets.loss },
    ...PROFIT_STEPS.map((v) => ({ value: String(v), label: `≥ ${compactRon(v, lang)}` })),
  ];
  const contactOpts: FilterOption[] = [
    { value: "", label: any, count: LEADS.length },
    { value: "yes", label: t({ en: "With contacts", ro: "Cu contacte" }), count: facets.withContacts },
    { value: "no", label: t({ en: "Without contacts", ro: "Fără contacte" }), count: LEADS.length - facets.withContacts },
  ];
  const groupLabel = (g: string) => (lang === "ro" ? ROLE_GROUP_LABELS[g]?.ro : ROLE_GROUP_LABELS[g]?.en) ?? g.replace(/_/g, " ");
  const hiringOpts: FilterOption[] = [
    { value: "", label: any },
    { value: "yes", label: t({ en: "Hiring now", ro: "Angajează acum" }), count: facets.hiringOpen },
    ...Object.keys(facets.hiringGroups)
      .sort()
      .map((g) => ({ value: g, label: t({ en: `Hiring: ${groupLabel(g)}`, ro: `Angajează: ${groupLabel(g)}` }), count: facets.hiringGroups[g] })),
    { value: "no", label: t({ en: "No open ads", ro: "Fără anunțuri deschise" }), count: LEADS.length - facets.hiringOpen },
  ];
  const sourceOpts: FilterOption[] = (Object.keys(facets.sources) as LeadSource[]).sort().map((s) => ({ value: s, label: sourceText(s, lang), text: sourceText(s, lang), count: facets.sources[s] }));

  const SORTS: Array<{ sort: Sort; dir: Dir | null; label: string; short: string }> = [
    { sort: "updated", dir: null, label: t({ en: "Recently updated", ro: "Actualizate recent" }), short: t({ en: "Recently updated", ro: "Actualizate recent" }) },
    { sort: "favorites", dir: null, label: t({ en: "Favorites first", ro: "Favorite întâi" }), short: t({ en: "Favorites first", ro: "Favorite întâi" }) },
    { sort: "name", dir: "asc", label: t({ en: "Name A–Z", ro: "Nume A–Z" }), short: t({ en: "Name A–Z", ro: "Nume A–Z" }) },
    { sort: "name", dir: "desc", label: t({ en: "Name Z–A", ro: "Nume Z–A" }), short: t({ en: "Name Z–A", ro: "Nume Z–A" }) },
    { sort: "revenue", dir: "desc", label: t({ en: "Revenue: high → low", ro: "Cifră de afaceri: mare → mică" }), short: t({ en: "Revenue ↓", ro: "Cifră de afaceri ↓" }) },
    { sort: "revenue", dir: "asc", label: t({ en: "Revenue: low → high", ro: "Cifră de afaceri: mică → mare" }), short: t({ en: "Revenue ↑", ro: "Cifră de afaceri ↑" }) },
    { sort: "profit", dir: "desc", label: t({ en: "Net profit: high → low", ro: "Profit net: mare → mic" }), short: t({ en: "Net profit ↓", ro: "Profit net ↓" }) },
    { sort: "profit", dir: "asc", label: t({ en: "Net profit: low → high (losses first)", ro: "Profit net: mic → mare (pierderi întâi)" }), short: t({ en: "Net profit ↑", ro: "Profit net ↑" }) },
    { sort: "employees", dir: "desc", label: t({ en: "Employees: many → few", ro: "Angajați: mulți → puțini" }), short: t({ en: "Employees ↓", ro: "Angajați ↓" }) },
    { sort: "employees", dir: "asc", label: t({ en: "Employees: few → many", ro: "Angajați: puțini → mulți" }), short: t({ en: "Employees ↑", ro: "Angajați ↑" }) },
  ];
  const key = (s: Sort, d: Dir | null) => (d ? `${s}:${d}` : s);
  const current = SORTS.find((s) => s.sort === f.sort && s.dir === f.dir) ?? SORTS[0]!;
  const orNone = (v: string[]) => v;
  const favOn = f.fav;

  return (
    <div className="mt-3 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{t({ en: "Search leads", ro: "Caută leaduri" })}</span>
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-[var(--color-ink-500)]" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t({ en: "Search by name, tax ID or city", ro: "Caută după nume, CUI sau oraș" })}
            className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--color-ink-300)] bg-[var(--color-surface)] pr-3 pl-8 text-[13px] text-[var(--color-ink-900)] placeholder:text-[var(--color-ink-500)] focus:border-[var(--color-brand-700)] focus:outline-hidden"
          />
        </label>
        <div className="flex shrink-0 items-center gap-1">
          <FilterDropdown
            label={t({ en: "Sort", ro: "Sortare" })}
            mode="single"
            align="end"
            clearable={false}
            valueLabel={current.short}
            options={SORTS.map((s) => ({ value: key(s.sort, s.dir), label: s.label }))}
            selected={[key(current.sort, current.dir)]}
            onChange={(v) => {
              const [s, d] = (v[0] ?? "updated").split(":") as [Sort, Dir | undefined];
              set({ sort: s, dir: d ?? null });
            }}
          />
          {f.dir ? (
            <button
              type="button"
              aria-label={t({ en: "Reverse order", ro: "Inversează ordinea" })}
              aria-pressed={f.dir === "asc"}
              title={f.dir === "asc" ? t({ en: "Ascending", ro: "Crescător" }) : t({ en: "Descending", ro: "Descrescător" })}
              onClick={() => set({ dir: f.dir === "asc" ? "desc" : "asc" })}
              className="inline-flex size-9 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border border-[var(--color-ink-300)] bg-[var(--color-surface)] text-[var(--color-ink-900)] hover:bg-[var(--color-canvas)]"
            >
              {f.dir === "asc" ? <ArrowUpNarrowWide className="size-4" aria-hidden /> : <ArrowDownWideNarrow className="size-4" aria-hidden />}
            </button>
          ) : null}
        </div>
      </div>

      {/* One row; scrolls sideways on narrow screens instead of wrapping. */}
      <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:px-1">
        <button
          type="button"
          aria-pressed={favOn}
          onClick={() => set({ fav: !favOn })}
          className={cn(
            "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 text-[13px] whitespace-nowrap transition-colors duration-150",
            favOn
              ? "border-[var(--color-warn)] bg-[var(--color-warn-tint)] text-[var(--color-ink-900)]"
              : "border-[var(--color-ink-300)] bg-[var(--color-surface)] text-[var(--color-ink-700)] hover:bg-[var(--color-canvas)]",
          )}
        >
          <Star className="size-3.5 text-[var(--color-warn)]" fill={favOn ? "currentColor" : "none"} aria-hidden /> {t({ en: "Favorites", ro: "Favorite" })}
          {stars.size ? <span className="text-[12px] text-[var(--color-ink-500)] tabular-nums">{stars.size}</span> : null}
        </button>
        <FilterDropdown label={t({ en: "Stage", ro: "Etapă" })} mode="multi" options={stageOpts} selected={f.stages} onChange={(v) => set({ stages: orNone(v) })} />
        <FilterDropdown label={t({ en: "County", ro: "Județ" })} mode="multi" options={countyOpts} selected={f.counties} onChange={(v) => set({ counties: v })} />
        <FilterDropdown label={t({ en: "Employees", ro: "Angajați" })} mode="multi" options={sizeOpts} selected={f.sizes} onChange={(v) => set({ sizes: v })} />
        <FilterDropdown label={t({ en: "Industry", ro: "Industrie" })} mode="multi" options={caenOpts} selected={f.caen} onChange={(v) => set({ caen: v })} />
        <FilterDropdown label={t({ en: "Revenue", ro: "Cifră de afaceri" })} mode="single" options={revenueOpts} selected={f.revenue ? [f.revenue] : []} onChange={(v) => set({ revenue: v[0] ?? "" })} />
        <FilterDropdown label={t({ en: "Profit", ro: "Profit" })} mode="single" options={profitOpts} selected={f.profit ? [f.profit] : []} onChange={(v) => set({ profit: v[0] ?? "" })} />
        <FilterDropdown label={t({ en: "Contacts", ro: "Contacte" })} mode="single" options={contactOpts} selected={f.contacts ? [f.contacts] : []} onChange={(v) => set({ contacts: v[0] ?? "" })} />
        <FilterDropdown label={t({ en: "Hiring", ro: "Angajări" })} mode="single" options={hiringOpts} selected={f.hiring ? [f.hiring] : []} onChange={(v) => set({ hiring: v[0] ?? "" })} />
        <FilterDropdown label={t({ en: "Source", ro: "Sursă" })} mode="multi" options={sourceOpts} selected={f.sources} onChange={(v) => set({ sources: v })} />
        {n > 0 ? (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] px-2 text-[12px] whitespace-nowrap text-[var(--color-brand-700)] hover:bg-[var(--color-canvas)]"
          >
            <X className="size-3.5" aria-hidden /> {t({ en: "Clear", ro: "Șterge" })}
            {n > 1 ? t({ en: ` all (${n})`, ro: ` tot (${n})` }) : ""}
          </button>
        ) : null}
      </div>
    </div>
  );
}

// --- selectable list ----------------------------------------------------------------

function BulkList({ rows, stars }: { rows: Lead[]; stars: Set<string> }) {
  const { t } = useI18n();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<string | null>(null);
  const ids = [...selected].filter((id) => rows.some((r) => r.id === id));
  const allOn = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const star = (on: boolean) => {
    setStars(ids, on);
    const k = ids.length;
    setResult(
      on
        ? t({ en: `${k} ${k === 1 ? "lead" : "leads"} added to favorites.`, ro: `${k} ${k === 1 ? "lead adăugat" : "leaduri adăugate"} la favorite.` })
        : t({ en: `${k} ${k === 1 ? "lead" : "leads"} removed from favorites.`, ro: `${k} ${k === 1 ? "lead scos" : "leaduri scoase"} din favorite.` }),
    );
    setSelected(new Set());
  };

  return (
    <div className="mt-4">
      <div className="mb-2 flex flex-wrap items-center gap-3 text-[12.5px]">
        <label className="inline-flex items-center gap-2 text-[var(--color-ink-700)]">
          <input
            type="checkbox"
            checked={allOn}
            onChange={() => setSelected(allOn ? new Set() : new Set(rows.map((r) => r.id)))}
            className="h-4 w-4 accent-[var(--color-brand-600)]"
          />
          {t({ en: `Select all (${rows.length})`, ro: `Selectează tot (${rows.length})` })}
        </label>
        {result ? (
          <span role="status" className="text-[var(--color-ink-700)]">
            {result}
          </span>
        ) : null}
      </div>

      {ids.length > 0 ? (
        <div className="sticky top-2 z-10 mb-2 rounded-[var(--radius-md)] border border-[var(--color-ink-300)] bg-[var(--color-surface)] p-3 shadow-[var(--shadow-md)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[13px] font-medium text-[var(--color-ink-900)]">{t({ en: `${ids.length} selected`, ro: `${ids.length} selectate` })}</span>
            <button type="button" className={buttonClass("ghost", "sm")} onClick={() => star(true)}>
              <Star size={14} aria-hidden /> {t({ en: "Add to favorites", ro: "Adaugă la favorite" })}
            </button>
            <button type="button" className={buttonClass("ghost", "sm")} onClick={() => star(false)}>
              {t({ en: "Remove from favorites", ro: "Scoate din favorite" })}
            </button>
            <button type="button" className={buttonClass("ghost", "sm", "ml-auto")} onClick={() => setSelected(new Set())}>
              {t({ en: "Clear selection", ro: "Golește selecția" })}
            </button>
          </div>
        </div>
      ) : null}

      <ul className={cn(cardClass, "divide-y divide-[var(--color-ink-200)] overflow-hidden")}>
        {rows.map((l) => (
          <li
            key={l.id}
            className={cn(
              "flex items-stretch transition-colors duration-150",
              selected.has(l.id) ? "bg-[var(--color-brand-50)] hover:bg-[var(--color-brand-100)]" : "hover:bg-[var(--color-canvas)]",
            )}
          >
            <label className="flex shrink-0 cursor-pointer items-center pr-1 pl-4">
              <input
                type="checkbox"
                checked={selected.has(l.id)}
                onChange={() => toggle(l.id)}
                className="h-4 w-4 accent-[var(--color-brand-600)]"
                aria-label={t({ en: "Select the lead", ro: "Selectează leadul" })}
              />
            </label>
            <div className="min-w-0 flex-1">
              <LeadRow lead={l} href={href.lead(l.id)} starred={stars.has(l.id)} badges={<TierPill lead={l} />} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
