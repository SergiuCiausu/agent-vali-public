/**
 * Where a lead came from (pipeline-50-plan.md, #8). Stored once, on creation,
 * as `business.lead_source`; a later upsert never changes it.
 * Dependency-free so the UI can import it.
 */

import { LEAD_SOURCE } from "./vocab/lead";

export const LEAD_SOURCES = ["mfp", "anaf_direct", "listafirme", "csv", "manual", "referral"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

/** The labels live in vocab/lead.ts (ui-ssot-plan.md). */
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = Object.fromEntries(
  LEAD_SOURCES.map((s) => [s, LEAD_SOURCE.label(s)]),
) as Record<LeadSource, string>;

export const isLeadSource = (s: unknown): s is LeadSource => typeof s === "string" && (LEAD_SOURCES as readonly string[]).includes(s);

/** The script that created a lead, to its source. For backfilling leads made before #8. */
export function leadSourceFromRun(scriptId: string | null | undefined, stageReason: string | null | undefined): LeadSource | null {
  if (scriptId === "discover-mfp") return "mfp";
  if (scriptId === "cuis") return "anaf_direct";
  if (stageReason === "csv ingest") return "csv";
  return null;
}
