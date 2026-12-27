/**
 * Role groups from config/factory_titles.json, with display labels, and the
 * order contacts are looked for in.
 * Dependency-free so the UI can import it.
 */

/** Who to find at a factory, best first. Discovery looks for every rung and doesn't stop at the first hit. */
export const PRIORITY_LADDER = [
  "maintenance",
  "maintenance_technician",
  "production",
  "procurement",
  "general",
  "ownership_decision_makers",
] as const;

export const LADDER_LABELS: Record<(typeof PRIORITY_LADDER)[number], string> = {
  maintenance: "Șef mentenanță",
  maintenance_technician: "Tehnician",
  production: "Manager producție",
  procurement: "Achiziții",
  general: "Secretariat",
  ownership_decision_makers: "Admin / CEO",
};

/** The rungs that are a department to find. Below them, a contact is a way in rather than the target. */
export const DEPARTMENT_RUNGS = 4;

/** Reception and the owner aren't departments to ask a switchboard or a referral about. */
export const NOT_ASKED_ABOUT: ReadonlySet<string> = new Set(["general", "ownership_decision_makers"]);

/** Split the groups to search: ladder groups in ladder order, then everything else in its configured order. */
export function splitSearchGroups(groups: readonly string[], skip: readonly string[] = []): { ladder: string[]; rest: string[] } {
  const onLadder = (g: string) => (PRIORITY_LADDER as readonly string[]).includes(g);
  return {
    ladder: PRIORITY_LADDER.filter(g => groups.includes(g) && !skip.includes(g)),
    rest: groups.filter(g => !onLadder(g) && !skip.includes(g)),
  };
}

export interface RoleFacts {
  kind?: string | null | undefined;
  role_group?: string | null | undefined;
  seniority?: string | null | undefined;
}

/** The contact's group. Listafirme administrators carry only `seniority: "owner"`. */
export function effectiveGroup(c: RoleFacts): string | null {
  if (c.kind === "company_line") return null;
  if (c.role_group && (PRIORITY_LADDER as readonly string[]).includes(c.role_group)) return c.role_group;
  if (c.seniority === "owner") return "ownership_decision_makers";
  return c.role_group ?? null;
}

/** Position on the ladder, 0 being best. Null for a contact that isn't on it. */
export function ladderRank(c: RoleFacts): number | null {
  const i = (PRIORITY_LADDER as readonly string[]).indexOf(effectiveGroup(c) ?? "");
  return i < 0 ? null : i;
}

/** Order the coverage grid shows role groups in. */
export const COVERAGE_ORDER: string[] = [...PRIORITY_LADDER, "supply_chain", "quality", "plant_leadership", "commercial_finance_hr"];

/** Departments discovery searched for and found nobody (and no inbox) for, best rung first. */
export function unfilledGroups(d: { coverage: Record<string, string> } | null | undefined): string[] {
  if (!d) return [];
  const place = (g: string) => {
    const i = COVERAGE_ORDER.indexOf(g);
    return i < 0 ? COVERAGE_ORDER.length : i;
  };
  return Object.entries(d.coverage)
    .filter(([g, v]) => v === "unfilled" && !NOT_ASKED_ABOUT.has(g))
    .map(([g]) => g)
    .sort((a, b) => place(a) - place(b));
}

export const ROLE_GROUP_LABELS: Record<string, { en: string; ro: string }> = {
  maintenance: { en: "maintenance", ro: "mentenanță" },
  maintenance_technician: { en: "maintenance technicians", ro: "tehnicieni mentenanță" },
  production: { en: "production", ro: "producție" },
  supply_chain: { en: "logistics", ro: "logistică" },
  plant_leadership: { en: "plant management", ro: "conducerea fabricii" },
  quality: { en: "quality", ro: "calitate" },
  procurement: { en: "procurement", ro: "achiziții" },
  engineering: { en: "engineering", ro: "inginerie" },
  operations: { en: "operations", ro: "operațiuni" },
  commercial_finance_hr: { en: "commercial / finance / HR", ro: "comercial / financiar / HR" },
  general: { en: "general office", ro: "secretariat" },
  ownership_decision_makers: { en: "admin / CEO", ro: "administrator / CEO" },
};

export function roleGroupLabel(group: string | null | undefined): string {
  if (!group) return "—";
  return ROLE_GROUP_LABELS[group]?.ro ?? group.replace(/_/g, " ");
}
