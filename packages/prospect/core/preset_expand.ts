/**
 * ICP preset → discover-mfp options. Pure, shared by the Next run route
 * (ui/lib/preset.ts) and the weekly discovery automation (convex/automations.ts).
 */

export interface IcpPreset {
  /** Name shown for the built-in filter template seeded from this preset. */
  display_name?: string;
  caen_groups?: string[];
  counties?: string[] | null;
  employees_min?: number | null;
  employees_max?: number | null;
  revenue_min_eur?: number | null;
  exclude_dissolved?: boolean;
  exclude_vat_cancelled?: boolean;
  max_results?: number;
  /** Run by the weekly discovery automation (pipeline-50-plan.md, #9). */
  auto?: boolean;
}

export interface CaenConfig {
  [group: string]: { prefixes?: string[] } | string;
}

/** Rough EUR → RON for the revenue floor. */
export const RON_PER_EUR = 5;

export function caenPrefixesFromGroups(groups: string[], cfg: CaenConfig): string[] {
  const out = new Set<string>();
  for (const g of groups) {
    const entry = cfg[g];
    if (typeof entry === "object" && entry && Array.isArray(entry.prefixes)) {
      for (const p of entry.prefixes) out.add(p);
    }
  }
  return [...out];
}

/** Merge the preset into `opts` without overriding what the caller set, and drop `preset`. */
export function expandPresetWith(opts: Record<string, unknown>, preset: IcpPreset, caen: CaenConfig): Record<string, unknown> {
  const out: Record<string, unknown> = { ...opts };
  delete out.preset;
  if (opts.employeesMin == null && preset.employees_min != null) out.employeesMin = preset.employees_min;
  if (opts.employeesMax == null && preset.employees_max != null) out.employeesMax = preset.employees_max;
  if (opts.revenueRonMin == null && preset.revenue_min_eur != null) out.revenueRonMin = preset.revenue_min_eur * RON_PER_EUR;
  if (opts.excludeDissolved == null && preset.exclude_dissolved != null) out.excludeDissolved = preset.exclude_dissolved;
  if (opts.excludeVatCancelled == null && preset.exclude_vat_cancelled != null) out.excludeVatCancelled = preset.exclude_vat_cancelled;
  const has = Array.isArray(opts.caenPrefixes) && opts.caenPrefixes.length > 0;
  if (!has && preset.caen_groups && preset.caen_groups.length > 0) out.caenPrefixes = caenPrefixesFromGroups(preset.caen_groups, caen);
  return out;
}

/** All 42 county codes, for an automatic preset that names none. */
export const ALL_COUNTY_CODES = [
  "AB", "AG", "AR", "B", "BC", "BH", "BN", "BR", "BT", "BV", "BZ", "CJ", "CL", "CS", "CT", "CV", "DB", "DJ", "GJ", "GL", "GR",
  "HD", "HR", "IF", "IL", "IS", "MH", "MM", "MS", "NT", "OT", "PH", "SB", "SJ", "SM", "SV", "TL", "TM", "TR", "VL", "VN", "VS",
] as const;

/** discover-mfp options for an automatic run of this preset. */
export function autoDiscoveryOpts(preset: IcpPreset, caen: CaenConfig): Record<string, unknown> {
  const counties = preset.counties && preset.counties.length > 0 ? preset.counties : [...ALL_COUNTY_CODES];
  return expandPresetWith({ counties, limit: preset.max_results ?? 20 }, preset, caen);
}
