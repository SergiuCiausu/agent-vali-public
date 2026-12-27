/**
 * ICP scoring: pure, so the CLI (src/scripts/score_icp.ts) and the Convex jobs
 * (convex/actions_scoreIcp.ts, convex/icpRescore.ts) score a lead the same way.
 * Config: config/qualification.json. Inputs: the business payload, plus what
 * Convex knows about the lead (discovery facts, contacts, financials, ANAF).
 * Every input past the business is optional, so a partial picture still scores.
 * pipeline-50-plan.md, Batch 1.
 */
import { ICP_TIER } from "./vocab/lead";
import type { BusinessPayload } from "./schemas";
import { effectiveGroup } from "./role_groups";

/** The part of a discover-contacts result scoring reads. */
export interface ScoringSignals {
  facts: string[];
}

/** One contact, as scoring sees it. Company lines and role inboxes never count as a person. */
export interface ContactSignal {
  kind?: string | null | undefined;
  role_group?: string | null | undefined;
  seniority?: string | null | undefined;
  title?: string | null | undefined;
}

/** From the lead's filed years (`financials` table) and its MFP row. */
export interface FinancialSignals {
  /** Net turnover change across the trend window (up to 3 year-on-year steps), in %. */
  turnover_growth_pct: number | null;
  /** Newest net result (I18 − I19) above zero. */
  net_result_positive: boolean | null;
  /** Fixed assets (I1) change across the same window, in %: the company is investing. */
  fixed_assets_growth_pct: number | null;
  /** Newest turnover, RON. */
  turnover_ron: number | null;
}

/** What ANAF says about the company (companiesSeed.anafRaw), for the reject rules. */
export interface CompanyStatus {
  inactive?: boolean | null | undefined;
  vat_registered?: boolean | null | undefined;
  vat_cancelled?: boolean | null | undefined;
}

export interface ScoringInputs {
  discovery?: ScoringSignals | null | undefined;
  contacts?: ContactSignal[] | null | undefined;
  financials?: FinancialSignals | null | undefined;
  status?: CompanyStatus | null | undefined;
}

export interface Qualification {
  industries: string[];
  /** CAEN divisions (2 digits) that count as an industry match. The lead's `industry` text is usually empty. */
  caen_divisions?: string[];
  company_size_min: number | null;
  company_size_max: number | null;
  locations: string[];
  exclude_locations: string[];
  /** Role groups (config/factory_titles.json) that are the right person to talk to: `title_match`. */
  job_titles: string[];
  /** Seniorities that can decide (owner, director, manager): `seniority_match`. */
  seniorities: string[];
  /** Role groups that show a relevant department is reachable: `department_match`. */
  departments: string[];
  exclude_titles: string[];
  technologies: string[];
  keywords: string[];
  scoring: {
    industry_match: number;
    title_match: number;
    size_in_range: number;
    seniority_match: number;
    location_match: number;
    department_match: number;
    keyword_match?: number;
    /** C.7: job ads show they are hiring maintenance / production staff. */
    hiring_signal?: number;
    /** C.7: discovery verified at least one department inbox. */
    verified_role_inbox?: number;
    /** Turnover grew at least `financial.growth_min_pct` across the trend window. */
    revenue_growth?: number;
    /** Newest filed year closed with a net profit. */
    profitable?: number;
    /** Fixed assets grew at least `financial.investing_min_pct`: buying equipment. */
    investing?: number;
  };
  financial?: { growth_min_pct: number; investing_min_pct: number };
  /** Hard rules: any match rejects the lead, with the rule as its reason. */
  reject_if?: {
    anaf_inactive?: boolean;
    vat_cancelled?: boolean;
    /** Known headcount below this. Unknown headcount never rejects. */
    employees_below?: number | null;
    /** Known newest turnover below this, RON. Unknown turnover never rejects. */
    revenue_below_ron?: number | null;
    /** Legal forms (upper case, as on `legal_suffix`) that are never a client. */
    legal_forms?: string[];
  };
  tiers: { hot: number; warm: number; cold: number };
}

export type Tier = "hot" | "warm" | "cold" | "nurture";

export interface ScoreResult {
  score: number;
  tier: Tier;
  reasons: string[];
  /** Points per reason that scored. Reasons with no entry (rejections, hiring detail) scored nothing on their own. */
  points: Record<string, number>;
  rejected: boolean;
}

/** Groups whose hiring is a buying signal for a downtime / maintenance offer. */
const SIGNAL_GROUPS = ["maintenance", "maintenance_technician", "production"];

/** Seniority from a job title, when discovery didn't set one. Romanian and English. */
export function titleSeniority(title: string | null | undefined): "owner" | "director" | "manager" | null {
  const t = (title ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!t.trim()) return null;
  if (/\b(administrator|asociat|actionar|proprietar|owner|founder|fondator)\b/.test(t)) return "owner";
  if (/\b(director|ceo|coo|cto|cfo|chief|head of|general manager|vp|vice ?president)\b/.test(t)) return "director";
  if (/\b(manager|sef|responsabil|coordonator|supervisor|lead|inginer sef)\b/.test(t)) return "manager";
  return null;
}

function contactSeniority(c: ContactSignal): string | null {
  return c.seniority ?? titleSeniority(c.title);
}

const isPerson = (c: ContactSignal) => c.kind !== "company_line" && c.kind !== "role_inbox";

/** Points for one rule, 0 when the weight is missing. */
const w = (n: number | undefined) => n ?? 0;

/** Every hard rule that matches, as reasons ("reject:anaf_inactive", …). */
export function rejectReasons(business: BusinessPayload, cfg: Qualification, inputs: ScoringInputs = {}): string[] {
  const r = cfg.reject_if;
  const out: string[] = [];
  const loc = business.country?.toUpperCase() ?? "";
  if (cfg.exclude_locations.some(l => l.toUpperCase() === loc)) out.push("excluded_location");
  if (!r) return out;
  if (r.anaf_inactive && inputs.status?.inactive === true) out.push("reject:anaf_inactive");
  if (r.vat_cancelled && inputs.status?.vat_cancelled === true) out.push("reject:vat_cancelled");
  if (r.employees_below != null && business.employees_estimate != null && business.employees_estimate < r.employees_below) {
    out.push("reject:employees_below");
  }
  const turnover = inputs.financials?.turnover_ron ?? business.revenue_ron ?? null;
  if (r.revenue_below_ron != null && turnover != null && turnover < r.revenue_below_ron) out.push("reject:revenue_below");
  const form = business.legal_suffix?.toUpperCase() ?? null;
  if (form && r.legal_forms?.some(f => f.toUpperCase() === form)) out.push("reject:legal_form");
  return out;
}

export function scoreLead(
  business: BusinessPayload,
  cfg: Qualification,
  discovery: ScoringSignals | null = null,
  extra: Omit<ScoringInputs, "discovery"> = {},
): ScoreResult {
  const inputs: ScoringInputs = { ...extra, discovery };
  const rejections = rejectReasons(business, cfg, inputs);
  if (rejections.length > 0) return { score: 0, tier: "nurture", reasons: rejections, points: {}, rejected: true };

  const points: Record<string, number> = {};
  const reasons: string[] = [];
  const add = (reason: string, n: number) => {
    reasons.push(reason);
    if (n) points[reason] = n;
  };

  // Industry: the CAEN division first (every RO lead has one), the industry text as a fallback.
  const caenDiv = business.caen ? business.caen.padStart(4, "0").slice(0, 2) : null;
  const industryText = business.industry?.toLowerCase() ?? "";
  if ((caenDiv && cfg.caen_divisions?.includes(caenDiv)) || (industryText && cfg.industries.some(i => industryText.includes(i.toLowerCase())))) {
    add("industry_match", cfg.scoring.industry_match);
  }

  if (business.employees_estimate != null) {
    const minOk = cfg.company_size_min == null || business.employees_estimate >= cfg.company_size_min;
    const maxOk = cfg.company_size_max == null || business.employees_estimate <= cfg.company_size_max;
    if (minOk && maxOk) add("size_in_range", cfg.scoring.size_in_range);
  }

  const loc = business.country?.toUpperCase() ?? "";
  if (cfg.locations.length > 0 && cfg.locations.some(l => l.toUpperCase() === loc)) add("location_match", cfg.scoring.location_match);

  if (industryText && cfg.keywords.some(k => industryText.includes(k.toLowerCase()))) add("keyword_match", cfg.scoring.keyword_match ?? 5);

  // People: the best contact decides each rule once (pipeline-50-plan.md, #1).
  const people = (inputs.contacts ?? []).filter(isPerson);
  const groups = new Set(people.map(c => effectiveGroup(c)).filter((g): g is string => !!g));
  if (cfg.job_titles.some(g => groups.has(g))) add("title_match", cfg.scoring.title_match);
  if (people.some(c => { const s = contactSeniority(c); return !!s && cfg.seniorities.includes(s); })) add("seniority_match", cfg.scoring.seniority_match);
  if (cfg.departments.some(g => groups.has(g))) add("department_match", cfg.scoring.department_match);

  // C.7: signals from the discover-contacts job (plan.md 3.9).
  const facts = inputs.discovery?.facts ?? [];
  const hiring = SIGNAL_GROUPS.filter(g => facts.includes(`hiring_for_${g}`));
  if (hiring.length > 0) {
    reasons.push(...hiring.map(g => `hiring_for_${g}`));
    points.hiring_signal = cfg.scoring.hiring_signal ?? 10;
  }
  if (facts.some(f => f.startsWith("verified_role_inbox:"))) add("verified_role_inbox", cfg.scoring.verified_role_inbox ?? 3);

  // Financial signals (#3).
  const fin = inputs.financials;
  const th = cfg.financial ?? { growth_min_pct: 10, investing_min_pct: 10 };
  if (fin) {
    if (fin.turnover_growth_pct != null && fin.turnover_growth_pct >= th.growth_min_pct) add("revenue_growth", w(cfg.scoring.revenue_growth));
    if (fin.net_result_positive === true) add("profitable", w(cfg.scoring.profitable));
    if (fin.fixed_assets_growth_pct != null && fin.fixed_assets_growth_pct >= th.investing_min_pct) add("investing", w(cfg.scoring.investing));
  }

  const score = Object.values(points).reduce((a, b) => a + b, 0);
  return { score, tier: tierFor(score, cfg), reasons, points, rejected: false };
}

export function tierFor(score: number, cfg: Pick<Qualification, "tiers">): Tier {
  return score >= cfg.tiers.hot ? "hot" : score >= cfg.tiers.warm ? "warm" : score >= cfg.tiers.cold ? "cold" : "nurture";
}

// --- inputs from stored data ---------------------------------------------------

export interface FinYear {
  year: number;
  indicators: Record<string, number>;
  template: string;
  empty: boolean;
}

/** Trend window: three year-on-year steps, as in company_facts.ts. */
const TREND_YEARS = 4;

const pctChange = (from: number, to: number): number | null => (from > 0 ? Math.round(((to - from) / from) * 100) : null);

/**
 * Financial signals from filed years, with the MFP row as the newest year when
 * it is newer than every filing. Same indicator rules as company_facts.ts.
 */
export function financialSignals(
  years: FinYear[],
  mfp: { fiscalYear: number; revenueRon: number; profitRon: number } | null = null,
): FinancialSignals | null {
  const filed = years.filter(y => !y.empty && y.template === "standard").sort((a, b) => a.year - b.year);
  const newest = filed.at(-1) ?? null;
  const mfpNewer = !!mfp && (!newest || mfp.fiscalYear > newest.year);
  if (!newest && !mfp) return null;

  const net = (y: FinYear) => (y.indicators.I18 ?? 0) - (y.indicators.I19 ?? 0);
  const window = filed.slice(-TREND_YEARS);
  const first = window[0], last = window.at(-1);
  const trend = first && last && first !== last;
  return {
    turnover_growth_pct: trend ? pctChange(first.indicators.I13 ?? 0, last.indicators.I13 ?? 0) : null,
    net_result_positive: mfpNewer ? mfp!.profitRon > 0 : net(newest!) > 0,
    fixed_assets_growth_pct: trend ? pctChange(first.indicators.I1 ?? 0, last.indicators.I1 ?? 0) : null,
    turnover_ron: mfpNewer ? mfp!.revenueRon : newest!.indicators.I13 ?? null,
  };
}

/** ANAF v9 `found[]` entry, the parts scoring reads. */
export interface AnafRawLike {
  stare_inactiv?: { statusInactivi?: boolean | null } | null;
  inregistrare_scop_Tva?: {
    scpTVA?: boolean | null;
    perioade_TVA?: Array<{ data_sfarsit_ScpTVA?: string | null; data_anul_imp_ScpTVA?: string | null }> | null;
  } | null;
}

/**
 * VAT registration, split in two (#5): a company that was never VAT-registered
 * isn't "cancelled". Cancelled means not registered now, with a past period that
 * ended or was cancelled by ANAF. Without the raw answer, falls back to the old
 * `vat_status` string, where "cancelled" was set from the inactive flag.
 */
export function vatFlags(raw: AnafRawLike | null | undefined, legacyStatus?: string | null): { vat_registered: boolean | null; vat_cancelled: boolean | null } {
  const tva = raw?.inregistrare_scop_Tva;
  if (tva && typeof tva.scpTVA === "boolean") {
    const pastEnded = (tva.perioade_TVA ?? []).some(p => !!(p?.data_sfarsit_ScpTVA || p?.data_anul_imp_ScpTVA));
    return { vat_registered: tva.scpTVA, vat_cancelled: !tva.scpTVA && pastEnded };
  }
  if (legacyStatus === "active") return { vat_registered: true, vat_cancelled: false };
  if (legacyStatus === "not_registered") return { vat_registered: false, vat_cancelled: false };
  if (legacyStatus === "suspended") return { vat_registered: false, vat_cancelled: null };
  if (legacyStatus === "cancelled") return { vat_registered: false, vat_cancelled: null };
  return { vat_registered: null, vat_cancelled: null };
}

export function companyStatus(raw: AnafRawLike | null | undefined, seed?: { vat_status?: string | null; dissolved?: boolean | null } | null): CompanyStatus {
  const inactive = raw?.stare_inactiv?.statusInactivi ?? seed?.dissolved ?? null;
  return { inactive, ...vatFlags(raw, seed?.vat_status ?? null) };
}

/** Labels for the "why this tier" breakdown on the lead page (#7). */
export const REASON_LABELS: Record<string, string> = {
  industry_match: "Industrie țintă (CAEN)",
  size_in_range: "Mărime în interval",
  location_match: "Locație",
  keyword_match: "Cuvânt-cheie în industrie",
  title_match: "Contact cu rolul potrivit",
  seniority_match: "Contact care poate decide",
  department_match: "Departament relevant găsit",
  hiring_signal: "Angajează în mentenanță / producție",
  hiring_for_maintenance: "Angajează în mentenanță",
  hiring_for_maintenance_technician: "Angajează tehnicieni",
  hiring_for_production: "Angajează în producție",
  verified_role_inbox: "Adresă de departament verificată",
  revenue_growth: "Cifra de afaceri în creștere",
  profitable: "Profit în ultimul an",
  investing: "Investește (active imobilizate în creștere)",
  excluded_location: "Locație exclusă",
  "reject:anaf_inactive": "Inactivă la ANAF",
  "reject:vat_cancelled": "TVA anulat",
  "reject:employees_below": "Prea puțini angajați",
  "reject:revenue_below": "Cifră de afaceri sub prag",
  "reject:legal_form": "Formă juridică exclusă",
};

/** The labels live in vocab/lead.ts (ui-ssot-plan.md). */
export const TIER_LABELS: Record<Tier, string> = { hot: ICP_TIER.label("hot"), warm: ICP_TIER.label("warm"), cold: ICP_TIER.label("cold"), nurture: ICP_TIER.label("nurture") };

// --- legal form (#6) -------------------------------------------------------------

const fold = (s: string) => s.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** ANAF `forma_juridica` text to the short form on `legal_suffix`. Order matters: SCA before SA. */
const FORMA_JURIDICA: Array<[RegExp, string]> = [
  [/COMANDITA PE ACTIUNI/, "SCA"],
  [/COMANDITA SIMPLA/, "SCS"],
  [/RASPUNDERE LIMITATA/, "SRL"],
  [/PE ACTIUNI/, "SA"],
  [/NUME COLECTIV/, "SNC"],
  [/PERSOANA FIZICA AUTORIZATA/, "PFA"],
  [/INTREPRINDERE INDIVIDUALA/, "II"],
  [/INTREPRINDERE FAMILIALA/, "IF"],
  [/REGIE AUTONOMA/, "RA"],
  [/COOPERATIV/, "COOP"],
  [/COMPANIE NATIONALA|SOCIETATE NATIONALA/, "SA"],
];

/**
 * The company's legal form: ANAF's own `forma_juridica` first, then the name
 * ("ALFA PROD SRL"). Null when neither says, instead of guessing SRL.
 */
export function legalFormFrom(formaJuridica: string | null | undefined, name: string | null | undefined): string | null {
  const fj = fold(formaJuridica ?? "");
  if (fj.trim()) for (const [re, code] of FORMA_JURIDICA) if (re.test(fj)) return code;
  const n = fold(name ?? "");
  if (/\bS\.?\s?C\.?\s?A\b/.test(n)) return "SCA";
  if (/\bS\.?R\.?L\.?(?=\s|$|\W)/.test(n)) return "SRL";
  if (/\bS\.?A\.?(?=\s|$|\W)/.test(n)) return "SA";
  if (/\bPFA\b/.test(n)) return "PFA";
  if (/\bI\.?I\.?(?=\s|$)/.test(n)) return "II";
  if (/\bI\.?F\.?(?=\s|$)/.test(n)) return "IF";
  if (/\bSNC\b/.test(n)) return "SNC";
  if (/\bSCS\b/.test(n)) return "SCS";
  if (/\bR\.?A\.?(?=\s|$)/.test(n)) return "RA";
  return null;
}
