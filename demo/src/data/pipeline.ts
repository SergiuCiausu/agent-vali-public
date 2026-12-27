/**
 * The demo runs the real, exported pipeline code on the made-up companies:
 * ICP scoring (icp_score.ts with config/qualification.json), the discovery
 * filters (filter_template.ts + preset_expand.ts with config/icp_presets),
 * employer matching for job ads (job_postings.ts) and the spend caps (budget.ts).
 */
import qualificationJson from "@config/qualification.json";
import caenJson from "@config/caen_factory_codes.json";
import allFactories from "@config/icp_presets/all_factories.json";
import foodOnly from "@config/icp_presets/food_production_only.json";
import anafDirect from "@config/icp_presets/anaf_direct.json";
import listafirmeDefault from "@config/icp_presets/listafirme_default.json";
import {
  financialSignals,
  scoreLead,
  type FinancialSignals,
  type FinYear,
  type Qualification,
  type ScoreResult,
  type Tier,
} from "@prospect/core/icp_score";
import { caenPrefixesFor, fromIcpPreset, matchMfpRow, type TemplateFilters } from "@prospect/core/filter_template";
import type { CaenConfig, IcpPreset } from "@prospect/core/preset_expand";
import { matchEmployer } from "@prospect/core/job_postings";
import { budgetBlock, budgetUse, DEFAULT_BUDGETS } from "@prospect/core/budget";
import type { BusinessPayload } from "@prospect/core/schemas";
import { COMPANIES, SPENT_TODAY, type Company } from "./mock";

export const QUALIFICATION = qualificationJson as unknown as Qualification;
export const CAEN = caenJson as unknown as CaenConfig;

export interface Preset {
  key: string;
  label: { en: string; ro: string };
  preset: IcpPreset;
  filters: TemplateFilters;
}

const PRESET_LABELS: Record<string, { en: string; ro: string }> = {
  all_factories: { en: "All factories", ro: "Toate fabricile" },
  food_production_only: { en: "Food production only", ro: "Doar producție alimentară" },
  anaf_direct: { en: "Straight from ANAF", ro: "Direct ANAF" },
  listafirme_default: { en: "Registry default", ro: "Implicit listafirme" },
};

export const PRESETS: Preset[] = (
  [
    ["all_factories", allFactories],
    ["food_production_only", foodOnly],
    ["anaf_direct", anafDirect],
    ["listafirme_default", listafirmeDefault],
  ] as const
).map(([key, p]) => ({
  key,
  label: PRESET_LABELS[key]!,
  preset: p as unknown as IcpPreset,
  filters: fromIcpPreset(p as unknown as IcpPreset),
}));

export type Stage = "rejected" | "discovered" | "qualified" | "contacts_found";

export interface Lead extends Company {
  score: ScoreResult;
  fin: FinancialSignals | null;
  stage: Stage;
  facts: string[];
}

function finYears(c: Company): FinYear[] {
  return c.years.map((y) => ({
    year: y.year,
    template: "standard",
    empty: false,
    indicators: {
      I1: y.fixedAssets,
      I13: y.turnover,
      I18: Math.max(0, y.profit),
      I19: Math.max(0, -y.profit),
      I20: y.employees,
    },
  }));
}

function business(c: Company): BusinessPayload {
  const last = c.years.at(-1)!;
  return {
    name: { raw: c.name, normalized: c.name.toLowerCase() },
    country: "RO",
    sub_jurisdiction: c.county,
    legal_suffix: c.legalForm,
    domain: { raw: c.domain, normalized: c.domain },
    industry: null,
    employees_estimate: c.employees,
    employees_range: null,
    national_ids: { cui: c.cui },
    canonical_key: null,
    source_ids: {},
    caen: c.caen,
    city: c.city,
    revenue_ron: last.turnover,
    profit_ron: last.profit,
    lead_source: c.source,
  };
}

/** Facts the contact-discovery job would record: hiring for a signal role, a verified role inbox. */
function discoveryFacts(c: Company): string[] {
  const facts: string[] = [];
  for (const j of c.jobs) {
    if (matchEmployer({ legalName: c.name, city: c.city }, j.employer, j.city) && ["maintenance", "maintenance_technician", "production"].includes(j.group)) {
      facts.push(`hiring_for_${j.group}`);
    }
  }
  const inbox = c.contacts.find((x) => x.kind === "role_inbox" && x.emailStatus === "verified");
  if (inbox) facts.push(`verified_role_inbox:${inbox.email}`);
  return [...new Set(facts)];
}

export function scoreCompany(c: Company): Lead {
  const fin = financialSignals(finYears(c));
  const facts = discoveryFacts(c);
  const score = scoreLead(business(c), QUALIFICATION, { facts }, {
    contacts: c.contacts.map((x) => ({ kind: x.kind, role_group: x.roleGroup, seniority: x.seniority, title: x.title })),
    financials: fin,
    status: { inactive: c.inactive, vat_cancelled: c.vatCancelled },
  });
  const people = c.contacts.filter((x) => x.kind === "person").length;
  const stage: Stage = score.rejected ? "rejected" : people > 0 ? "contacts_found" : score.tier === "nurture" ? "discovered" : "qualified";
  return { ...c, fin, score, stage, facts };
}

export const LEADS: Lead[] = COMPANIES.map(scoreCompany).sort((a, b) => b.score.score - a.score.score);
export const leadById = (id: string) => LEADS.find((l) => l.id === id) ?? null;

/** Which leads a preset's filters keep, with the real MFP-row matcher. */
export function matchesPreset(l: Lead, p: Preset): boolean {
  const prefixes = caenPrefixesFor(p.filters, CAEN);
  const last = l.years.at(-1)!;
  return matchMfpRow(p.filters, prefixes, { caen: l.caen, employees: l.employees, revenueRon: last.turnover, profitRon: last.profit, county: l.county }) === "yes";
}

export const jobMatch = (l: Lead, employer: string, city: string) => matchEmployer({ legalName: l.name, city: l.city }, employer, city);

export const tierOrder: Tier[] = ["hot", "warm", "cold", "nurture"];

export function tierCounts(leads: Lead[]): Record<Tier, number> {
  const out: Record<Tier, number> = { hot: 0, warm: 0, cold: 0, nurture: 0 };
  for (const l of leads) if (!l.score.rejected) out[l.score.tier]++;
  return out;
}

export const BUDGETS = DEFAULT_BUDGETS;
export const BUDGET_USE = budgetUse(SPENT_TODAY, DEFAULT_BUDGETS);
/** Would one more paid lookup be refused today? The real cap check (its message is Romanian). */
export const paidLookupBlocked = (spentCredits: number) =>
  budgetBlock({ ...SPENT_TODAY, listafirme: spentCredits }, DEFAULT_BUDGETS, "listafirme", 1);
