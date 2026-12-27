import type { EnrichedPerson } from "../core/schemas";

export type EnrichmentOperation = "email_enrich" | "phone_enrich" | "full_enrich";

/** Input signals for enrichment — the person we already know something about. */
export interface EnrichmentCandidate {
  contact_id: string;
  lead_id: string;
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  linkedin_url: string | null;
  domain: string | null;
  company_name: string | null;
  country: string | null;
  apollo_person_id: string | null;
}

export interface EnrichmentOutcome {
  succeeded: boolean;
  reason: string | null;
  enriched: EnrichedPerson | null;
}

export interface EnrichmentProvider {
  name: string;
  /**
   * "paid" providers (FullEnrich, Apify) only run
   * for hot-tier leads unless the caller allows them (plan.md 3.9, C.5).
   * Defaults to "paid" when omitted, so a new provider is gated until marked free.
   */
  tier?: "free" | "paid";
  /** Credit cost for a successful operation of this type. */
  costFor(operation: EnrichmentOperation): number | null;
  /** Returns null if the provider can't attempt this candidate (no key, no signal). */
  canAttempt(candidate: EnrichmentCandidate, operation: EnrichmentOperation): boolean;
  attempt(
    candidate: EnrichmentCandidate,
    operation: EnrichmentOperation,
    opts: { stub?: boolean },
  ): Promise<EnrichmentOutcome>;
}
