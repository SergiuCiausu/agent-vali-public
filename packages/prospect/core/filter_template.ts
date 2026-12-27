/**
 * Filter templates (templates-plan.md §2): one vocabulary for "which companies",
 * shared by /templates/filters, discovery (MFP + ANAF), the weekly automation and,
 * later, /leads and the bulk scripts. Pure, safe in the browser and in Convex.
 *
 * Money is always RON. Empty / absent means "no filter" (an empty county list is
 * every county). `false` booleans are dropped: not excluding is the same as absent.
 */
import { z } from "zod";
import { ALL_COUNTY_CODES, RON_PER_EUR, type CaenConfig, type IcpPreset } from "./preset_expand";

export interface TemplateFilters {
  /** Keys of config/caen_factory_codes.json. */
  caenGroups?: string[];
  /** 2- or 4-digit CAEN codes, added to the groups. */
  caenPrefixes?: string[];
  /** ISO county codes; absent = all. */
  counties?: string[];
  employeesMin?: number;
  employeesMax?: number;
  revenueRonMin?: number;
  revenueRonMax?: number;
  profitRonMin?: number;
  profitRonMax?: number;
  excludeDissolved?: boolean;
  excludeVatCancelled?: boolean;
  // Only for places that work on existing leads.
  stages?: string[];
  icpTiers?: string[];
  hasContacts?: "yes" | "no";
  sources?: string[];
}

export const FILTER_FIELDS = [
  "caenGroups", "caenPrefixes", "counties",
  "employeesMin", "employeesMax", "revenueRonMin", "revenueRonMax", "profitRonMin", "profitRonMax",
  "excludeDissolved", "excludeVatCancelled",
  "stages", "icpTiers", "hasContacts", "sources",
] as const satisfies ReadonlyArray<keyof TemplateFilters>;
export type FilterField = (typeof FILTER_FIELDS)[number];

/** Fields that only make sense for leads already in the pipeline. */
export const PIPELINE_FIELDS: readonly FilterField[] = ["stages", "icpTiers", "hasContacts", "sources"];

/** Which fields each place that uses templates understands. A template's other fields are shown as "ignored here". */
export const CONSUMERS = {
  discoverMfp: [
    "caenGroups", "caenPrefixes", "counties",
    "employeesMin", "employeesMax", "revenueRonMin", "revenueRonMax", "profitRonMin", "profitRonMax",
    "excludeDissolved", "excludeVatCancelled",
  ],
  /** "Găsește contacte pe departamente (mai multe leaduri)": existing leads, its own form fields (see CONSUMER_PARAMS). */
  contactsBulk: ["counties", "stages", "employeesMin", "hasContacts", "icpTiers"],
} as const satisfies Record<string, readonly FilterField[]>;
export type ConsumerId = keyof typeof CONSUMERS;

// --- validation ---------------------------------------------------------------

const slugList = (max: number, re: RegExp, what: string) =>
  z.array(z.string().trim().regex(re, `${what} nu este valid.`)).max(max, `Prea multe valori la ${what}.`);
const count = z.number().int("Numărul de angajați trebuie să fie întreg.").min(0, "Numărul de angajați nu poate fi negativ.").max(1_000_000);
const ron = z.number().finite().min(-1e13).max(1e13);

export const TemplateFiltersSchema = z
  .object({
    caenGroups: slugList(60, /^[a-z_]{2,40}$/, "grupa CAEN").optional(),
    caenPrefixes: z.array(z.string().trim().regex(/^\d{2}(\d{2})?$/, "Codurile CAEN au 2 sau 4 cifre.")).max(100).optional(),
    counties: z
      .array(z.string().trim().toUpperCase().refine((c) => (ALL_COUNTY_CODES as readonly string[]).includes(c), { error: (iss) => `Județ necunoscut: ${String(iss.input)}.` }))
      .max(ALL_COUNTY_CODES.length)
      .optional(),
    employeesMin: count.optional(),
    employeesMax: count.optional(),
    revenueRonMin: ron.min(0, "Cifra de afaceri minimă nu poate fi negativă.").optional(),
    revenueRonMax: ron.min(0, "Cifra de afaceri maximă nu poate fi negativă.").optional(),
    profitRonMin: ron.optional(),
    profitRonMax: ron.optional(),
    excludeDissolved: z.boolean().optional(),
    excludeVatCancelled: z.boolean().optional(),
    stages: slugList(20, /^[a-z_]{2,30}$/, "etapa").optional(),
    icpTiers: z.array(z.enum(["hot", "warm", "cold", "nurture"])).max(4).optional(),
    hasContacts: z.enum(["yes", "no"]).optional(),
    sources: slugList(20, /^[a-z_]{2,20}$/, "sursa").optional(),
  })
  .strict()
  .superRefine((f, ctx) => {
    const pairs: Array<[number | undefined, number | undefined, string]> = [
      [f.employeesMin, f.employeesMax, "Minimul de angajați este mai mare decât maximul."],
      [f.revenueRonMin, f.revenueRonMax, "Cifra de afaceri minimă este mai mare decât maxima."],
      [f.profitRonMin, f.profitRonMax, "Profitul minim este mai mare decât maximul."],
    ];
    for (const [min, max, message] of pairs) if (min != null && max != null && min > max) ctx.addIssue({ code: "custom", message });
  });

/** Same meaning → same object: arrays deduped and sorted, empty values and `false` dropped. */
export function normalizeFilters(f: TemplateFilters): TemplateFilters {
  const out: TemplateFilters = {};
  for (const key of FILTER_FIELDS) {
    const v = f[key];
    if (v == null || v === false) continue;
    if (Array.isArray(v)) {
      const clean = v.map((s) => (key === "counties" ? s.trim().toUpperCase() : s.trim())).filter(Boolean);
      const arr = [...new Set(clean)].sort();
      if (arr.length) (out as Record<string, unknown>)[key] = arr;
    } else {
      (out as Record<string, unknown>)[key] = v;
    }
  }
  return out;
}

export type ParseResult = { ok: true; filters: TemplateFilters } | { ok: false; error: string };

/** Validate untrusted input (a form, a mutation argument) and normalize it. */
export function parseFilters(input: unknown): ParseResult {
  const r = TemplateFiltersSchema.safeParse(input ?? {});
  if (!r.success) return { ok: false, error: r.error.issues.map((i) => i.message).join(" ") };
  return { ok: true, filters: normalizeFilters(r.data as TemplateFilters) };
}

// --- comparing ----------------------------------------------------------------

/** Which of `fields` differ between a template and what the form holds now. Drives the `*`. */
export function diffFilters(
  base: TemplateFilters,
  current: TemplateFilters,
  fields: readonly FilterField[] = FILTER_FIELDS,
): { modified: boolean; changed: FilterField[] } {
  const a = normalizeFilters(base);
  const b = normalizeFilters(current);
  const changed = fields.filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null));
  return { modified: changed.length > 0, changed };
}

/** Fields a template sets that `consumer` can't apply. */
export function ignoredFields(f: TemplateFilters, consumer: ConsumerId): FilterField[] {
  const n = normalizeFilters(f);
  const ok = CONSUMERS[consumer] as readonly FilterField[];
  return FILTER_FIELDS.filter((k) => n[k] !== undefined && !ok.includes(k));
}

// --- CAEN ---------------------------------------------------------------------

/** What discovery searches when a template names no CAEN: manufacturing, CAEN 10–33. */
export const DEFAULT_DISCOVERY_PREFIXES: readonly string[] = Array.from({ length: 24 }, (_, i) => String(10 + i));

/** The CAEN prefixes a template covers: its groups' prefixes plus its own, with covered codes removed ("10" covers "1051"). */
export function caenPrefixesFor(f: TemplateFilters, caen: CaenConfig): string[] {
  const all = new Set(f.caenPrefixes ?? []);
  for (const g of f.caenGroups ?? []) {
    const entry = caen[g];
    if (typeof entry === "object" && entry && Array.isArray(entry.prefixes)) for (const p of entry.prefixes) all.add(p);
  }
  const list = [...all].sort();
  return list.filter((p) => !list.some((q) => q !== p && p.startsWith(q)));
}

// --- MFP rows -----------------------------------------------------------------

export interface MfpRowLike {
  caen: string;
  employees: number;
  revenueRon: number;
  profitRon: number;
  /** undefined = not looked up at ANAF yet, "" = ANAF didn't know. */
  county?: string | null;
}

/**
 * Does an MFP filing match? `prefixes` is caenPrefixesFor(); empty = any CAEN.
 * The MFP dataset has no county, so a row whose county isn't known yet is
 * "unknown" under a county filter: discovery looks those up at ANAF.
 * Dissolved / VAT status also need ANAF, so they aren't checked here.
 */
export function matchMfpRow(f: TemplateFilters, prefixes: readonly string[], r: MfpRowLike): "yes" | "no" | "county_unknown" {
  if (prefixes.length && !prefixes.some((p) => r.caen.startsWith(p))) return "no";
  if (f.employeesMin != null && r.employees < f.employeesMin) return "no";
  if (f.employeesMax != null && r.employees > f.employeesMax) return "no";
  if (f.revenueRonMin != null && r.revenueRon < f.revenueRonMin) return "no";
  if (f.revenueRonMax != null && r.revenueRon > f.revenueRonMax) return "no";
  if (f.profitRonMin != null && r.profitRon < f.profitRonMin) return "no";
  if (f.profitRonMax != null && r.profitRon > f.profitRonMax) return "no";
  if (f.counties?.length) {
    if (!r.county) return "county_unknown";
    if (!f.counties.includes(r.county)) return "no";
  }
  return "yes";
}

// --- adapters -----------------------------------------------------------------

/** A config/icp_presets/*.json preset as template filters (the built-in seed). `max_results` is a budget, not a filter. */
export function fromIcpPreset(p: IcpPreset): TemplateFilters {
  return normalizeFilters({
    ...(p.caen_groups ? { caenGroups: p.caen_groups } : {}),
    ...(p.counties ? { counties: p.counties } : {}),
    ...(p.employees_min != null ? { employeesMin: p.employees_min } : {}),
    ...(p.employees_max != null ? { employeesMax: p.employees_max } : {}),
    ...(p.revenue_min_eur != null ? { revenueRonMin: p.revenue_min_eur * RON_PER_EUR } : {}),
    ...(p.exclude_dissolved != null ? { excludeDissolved: p.exclude_dissolved } : {}),
    ...(p.exclude_vat_cancelled != null ? { excludeVatCancelled: p.exclude_vat_cancelled } : {}),
  });
}

/** discover-mfp options for these filters. No county = every county, as the weekly run does today. */
export function toDiscoverMfpOpts(f: TemplateFilters, caen: CaenConfig): Record<string, unknown> {
  const n = normalizeFilters(f);
  const prefixes = caenPrefixesFor(n, caen);
  return {
    counties: n.counties?.length ? n.counties : [...ALL_COUNTY_CODES],
    ...(prefixes.length ? { caenPrefixes: prefixes } : {}),
    ...(n.employeesMin != null ? { employeesMin: n.employeesMin } : {}),
    ...(n.employeesMax != null ? { employeesMax: n.employeesMax } : {}),
    ...(n.revenueRonMin != null ? { revenueRonMin: n.revenueRonMin } : {}),
    ...(n.revenueRonMax != null ? { revenueRonMax: n.revenueRonMax } : {}),
    ...(n.profitRonMin != null ? { profitRonMin: n.profitRonMin } : {}),
    ...(n.profitRonMax != null ? { profitRonMax: n.profitRonMax } : {}),
    ...(n.excludeDissolved ? { excludeDissolved: true } : {}),
    ...(n.excludeVatCancelled ? { excludeVatCancelled: true } : {}),
  };
}

/** Results per template in the weekly discovery: a budget, so it lives here, not in the template. Same as the old preset default. */
export const AUTO_DISCOVERY_LIMIT = 20;

/** discover-mfp options for the weekly run of a template marked "Automat săptămânal". */
export function weeklyDiscoveryOpts(t: TemplateRef, caen: CaenConfig): Record<string, unknown> {
  const use: TemplateUse = { tid: t.tid, name: t.name, version: t.version, modified: false, changed: [] };
  return { ...toDiscoverMfpOpts(t.filters, caen), limit: AUTO_DISCOVERY_LIMIT, template: use };
}

/** The legacy preset shape the CLI reads (config/icp_presets/*.json), plus what it can't express. */
export interface CliPreset extends IcpPreset {
  preset_name: string;
  caen_groups: string[];
  counties: string[] | null;
  employees_min: number | null;
  employees_max: number | null;
  revenue_min_eur: number | null;
  exclude_dissolved: boolean;
  exclude_vat_cancelled: boolean;
  max_results: number;
  /** Every CAEN prefix to search: the groups expanded, typed codes added, the default factory range if neither. */
  caen_prefixes: string[];
  revenue_ron_max: number | null;
  profit_ron_min: number | null;
  profit_ron_max: number | null;
}

/** A filter template for `orchestrator discover --mfp --preset <name|tid>` and `search --preset`. Pipeline-only fields don't apply. */
export function toCliPreset(t: { tid: string; name: string; filters: TemplateFilters }, caen: CaenConfig): CliPreset {
  const n = normalizeFilters(t.filters);
  return {
    preset_name: t.tid,
    display_name: t.name,
    caen_groups: n.caenGroups ?? [],
    caen_prefixes: caenPrefixesFor(n, caen),
    counties: n.counties?.length ? n.counties : null,
    employees_min: n.employeesMin ?? null,
    employees_max: n.employeesMax ?? null,
    revenue_min_eur: n.revenueRonMin != null ? n.revenueRonMin / RON_PER_EUR : null,
    revenue_ron_max: n.revenueRonMax ?? null,
    profit_ron_min: n.profitRonMin ?? null,
    profit_ron_max: n.profitRonMax ?? null,
    exclude_dissolved: n.excludeDissolved === true,
    exclude_vat_cancelled: n.excludeVatCancelled === true,
    max_results: AUTO_DISCOVERY_LIMIT,
  };
}

/** The template a CLI `--preset` names: its tid, "seed:<name>" for a preset file name, or its name (case and diacritics ignored). */
export function findTemplateByRef<T extends { tid: string; name: string; archived: boolean }>(all: readonly T[], ref: string): T | null {
  const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const live = all.filter((t) => !t.archived);
  return live.find((t) => t.tid === ref) ?? live.find((t) => t.tid === `seed:${ref}`) ?? live.find((t) => fold(t.name) === fold(ref)) ?? null;
}

// --- template ⇄ script form, per consumer ------------------------------------------

/** discover-contacts-bulk's single "stage" select. A template with another or several stages runs on any open stage. */
export const CONTACTS_BULK_STAGES = ["discovered", "qualified", "contacts_found"] as const;

/**
 * How a consumer's form fields hold template filters. discover-mfp's fields are
 * named like the filters; discover-contacts-bulk has its own (stage,
 * minEmployees, onlyWithoutContacts, includeCold).
 */
export const CONSUMER_PARAMS: Record<ConsumerId, {
  /** Template → form values. Every field gets a value, so leftovers from a previous pick are cleared. */
  toParams: (f: TemplateFilters) => Record<string, unknown>;
  /** Form values → TemplateFilters input (validated by parseFilters). */
  fromParams: (p: Record<string, unknown>) => Record<string, unknown>;
}> = {
  discoverMfp: {
    toParams: (f) => {
      const out: Record<string, unknown> = {};
      for (const k of CONSUMERS.discoverMfp) {
        const v = f[k];
        if (Array.isArray(v)) out[k] = [...v];
        else if (typeof v === "boolean") out[k] = v;
        else if (k === "excludeDissolved" || k === "excludeVatCancelled") out[k] = false;
        else if (k === "caenGroups" || k === "caenPrefixes" || k === "counties") out[k] = [];
        else out[k] = v ?? undefined;
      }
      return out;
    },
    fromParams: (p) => filtersFromParams(p, CONSUMERS.discoverMfp),
  },
  contactsBulk: {
    toParams: (f) => ({
      counties: f.counties ? [...f.counties] : [],
      stage: f.stages?.length === 1 && (CONTACTS_BULK_STAGES as readonly string[]).includes(f.stages[0]!) ? f.stages[0] : "any",
      minEmployees: f.employeesMin ?? 0,
      onlyWithoutContacts: f.hasContacts === "no",
      includeCold: !!f.icpTiers?.some((t) => t === "cold" || t === "nurture"),
    }),
    fromParams: (p) => {
      const counties = typeof p.counties === "string" ? p.counties.split(/[\s,;]+/).filter(Boolean) : Array.isArray(p.counties) ? p.counties : [];
      const min = Number(p.minEmployees);
      return {
        ...(counties.length ? { counties } : {}),
        ...(typeof p.stage === "string" && p.stage && p.stage !== "any" ? { stages: [p.stage] } : {}),
        ...(Number.isFinite(min) && min > 0 ? { employeesMin: min } : {}),
        ...(p.onlyWithoutContacts === true ? { hasContacts: "no" } : {}),
        ...(p.includeCold === true ? { icpTiers: ["hot", "warm", "cold", "nurture"] } : {}),
      };
    },
  },
};

/**
 * The template as this consumer's form can hold it: what the form shows right
 * after picking it. The "*" compares against this, so a template the form
 * can't express exactly (two stages, say) isn't "modified" before any edit.
 */
export function asConsumerSees(f: TemplateFilters, consumer: ConsumerId): TemplateFilters {
  const c = CONSUMER_PARAMS[consumer];
  const r = parseFilters(c.fromParams(c.toParams(f)));
  return r.ok ? r.filters : {};
}

/** Form params → filters + which template they started from, "*" worked out against the saved template. */
export function templateUseFor(
  consumer: ConsumerId, params: Record<string, unknown>, template: TemplateRef | null,
): { ok: true; use: TemplateUse | null } | { ok: false; error: string } {
  const parsed = parseFilters(CONSUMER_PARAMS[consumer].fromParams(params));
  if (!parsed.ok) return parsed;
  if (!template) return { ok: true, use: null };
  const d = diffFilters(asConsumerSees(template.filters, consumer), parsed.filters, CONSUMERS[consumer]);
  return { ok: true, use: { tid: template.tid, name: template.name, version: template.version, modified: d.modified, changed: d.changed } };
}

// --- a discovery run from the form ----------------------------------------------

/** discover-mfp params that are budgets, not filters: never part of a template. */
export const DISCOVER_MFP_BUDGET_KEYS = ["limit", "maxAnafCalls", "fetchContacts", "maxListafirmeCredits"] as const;

export interface TemplateRef { tid: string; name: string; version: number; filters: TemplateFilters }
/** Stored on the run (opts.template) so history can say "Name *" and which fields changed. */
export interface TemplateUse { tid: string; name: string; version: number; modified: boolean; changed: FilterField[] }

const ARRAY_FIELDS = new Set<FilterField>(["caenGroups", "caenPrefixes", "counties", "stages", "icpTiers", "sources"]);
const NUMBER_FIELDS = new Set<FilterField>(["employeesMin", "employeesMax", "revenueRonMin", "revenueRonMax", "profitRonMin", "profitRonMax"]);

/** The filter fields of a script form, as TemplateFilters input. Accepts "CT,CL" strings and numeric strings. */
export function filtersFromParams(params: Record<string, unknown>, fields: readonly FilterField[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of fields) {
    const v = params[k];
    if (v == null || v === "") continue;
    if (ARRAY_FIELDS.has(k)) out[k] = typeof v === "string" ? v.split(/[\s,;]+/).filter(Boolean) : v;
    else if (NUMBER_FIELDS.has(k)) out[k] = typeof v === "string" ? Number(v.replace(/\s/g, "")) : v;
    else out[k] = v;
  }
  return out;
}

/**
 * Form params → discover-mfp options, plus which template they started from.
 * `modified` is worked out here, against the saved template, never taken from
 * the browser. The template itself is not changed by a run.
 */
export function discoverMfpRun(
  params: Record<string, unknown>,
  template: TemplateRef | null,
  caen: CaenConfig,
): { ok: true; opts: Record<string, unknown>; use: TemplateUse | null } | { ok: false; error: string } {
  const fields = CONSUMERS.discoverMfp as readonly FilterField[];
  const parsed = parseFilters(filtersFromParams(params, fields));
  if (!parsed.ok) return parsed;
  const opts: Record<string, unknown> = toDiscoverMfpOpts(parsed.filters, caen);
  for (const k of DISCOVER_MFP_BUDGET_KEYS) if (params[k] !== undefined && params[k] !== "") opts[k] = params[k];
  if (!template) return { ok: true, opts, use: null };
  const d = diffFilters(template.filters, parsed.filters, fields);
  const use: TemplateUse = { tid: template.tid, name: template.name, version: template.version, modified: d.modified, changed: d.changed };
  opts.template = use;
  return { ok: true, opts, use };
}
