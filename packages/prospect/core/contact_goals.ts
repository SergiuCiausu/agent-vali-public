/**
 * Batch 5 of pipeline-50-plan.md: which departments a lead should have someone in
 * (#12), and which ICP tiers contact discovery runs for by default (#14).
 */
import { PRIORITY_LADDER } from "./role_groups";

/** Departments every lead should have a named person in. `coverage_goal` in config/contact_kpis.json. */
export const DEFAULT_COVERAGE_GOAL = ["maintenance", "procurement", "production"];

export function coverageGoalFrom(raw: unknown): string[] {
  const g = (raw as { coverage_goal?: unknown } | null)?.coverage_goal;
  if (!Array.isArray(g)) return DEFAULT_COVERAGE_GOAL;
  const clean = g.filter((x): x is string => typeof x === "string" && /^[a-z_]+$/.test(x));
  return clean.length ? [...new Set(clean)] : DEFAULT_COVERAGE_GOAL;
}

/** A department counts as covered by a named person: from the last discovery run, or added since. */
export function goalCoverage(
  goal: readonly string[], coverage: Record<string, string> | null | undefined, peopleByGroup: Record<string, number>,
): { filled: string[]; missing: string[] } {
  const filled: string[] = [];
  const missing: string[] = [];
  for (const g of goal) ((peopleByGroup[g] ?? 0) > 0 || coverage?.[g] === "found" ? filled : missing).push(g);
  return { filled, missing };
}

/** "production, maintenance" → known role groups only, in ladder order first. */
export function parseGroups(raw: unknown): string[] | null {
  const list = (Array.isArray(raw) ? raw : String(raw ?? "").split(/[\s,]+/))
    .map((s) => String(s).trim().toLowerCase()).filter((s) => /^[a-z_]+$/.test(s));
  if (!list.length) return null;
  const ladder = PRIORITY_LADDER.filter((g) => list.includes(g));
  return [...new Set([...ladder, ...list])];
}

/** Tiers discovery leaves out unless "include și leadurile reci" is ticked (#14). */
export const DISCOVERY_SKIP_TIERS: readonly string[] = ["cold", "nurture"];

/** A lead with no score yet still runs: nothing says it's cold. */
export function skipsDiscovery(tier: string | null | undefined, includeCold: boolean): boolean {
  return !includeCold && !!tier && DISCOVERY_SKIP_TIERS.includes(tier);
}

// --- #15 manual contact ---------------------------------------------------------

export interface ManualContactInput {
  fullName: string;
  email?: string | null;
  phone?: string | null;
  linkedinUrl?: string | null;
}

/** What's wrong with a hand-typed contact, or null. A name, and at least one way to reach them. */
export function manualContactProblem(c: ManualContactInput): string | null {
  const name = c.fullName.trim();
  if (name.length < 3 || !/\s/.test(name)) return "Scrieți numele complet (prenume și nume).";
  if (name.length > 120) return "Numele este prea lung.";
  const email = c.email?.trim();
  const phone = c.phone?.trim();
  const li = c.linkedinUrl?.trim();
  if (!email && !phone && !li) return "Adăugați cel puțin un email, un telefon sau un profil LinkedIn.";
  if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) return "Emailul nu arată ca o adresă validă.";
  if (phone && phone.replace(/\D/g, "").length < 9) return "Telefonul are prea puține cifre.";
  if (li && !/linkedin\.com\/in\/[^/\s]+/i.test(li)) return "Linkul LinkedIn trebuie să fie un profil (linkedin.com/in/…).";
  return null;
}
