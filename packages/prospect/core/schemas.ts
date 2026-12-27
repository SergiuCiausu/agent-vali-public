import { z } from "zod";

// =============================================================================
// Record envelope — every appended ledger line wears this.
// =============================================================================

export const Actor = z.enum(["ai", "human", "system"]);
export type Actor = z.infer<typeof Actor>;

export const RecordSource = z.enum([
  "ai",
  "human",
  "human_audit",
  "system",
  "csv",
  "apollo",
  "apollo_webhook",
  // Providers no longer called (pipeline-50-plan.md, #10). Kept so older ledger records still parse.
  "contactout",
  "lusha",
  "clearbit",
  "zoominfo",
  "fullenrich",
  "fullenrich_webhook",
  "apify",
  "resend",
  "anthropic",
  "listafirme",
  "anaf",
  // Sub-phase C contact sources (plan.md 3.9). One value per source so every
  // contact keeps where it came from.
  "domain_finder",
  "website",
  "serp_xray",
  "email_pattern",
  "smtp_verify",
  "job_posting",
  "press",
  "social",
  "role_inbox",
  "call",
  "referral",
  "register",
]);
export type RecordSource = z.infer<typeof RecordSource>;

export const RecordStatus = z.enum(["active", "needs_review", "superseded"]);
export type RecordStatus = z.infer<typeof RecordStatus>;

export const RecordEnvelope = z.object({
  id: z.string(),
  ts: z.iso.datetime(),
  actor: Actor,
  run_id: z.string(),
  source: RecordSource,
  status: RecordStatus.default("active"),
  supersedes: z.string().nullable().default(null),
  candidate_match_id: z.string().nullable().default(null),
  deleted: z.boolean().default(false),
  payload: z.unknown(),
});
export type RecordEnvelope = z.infer<typeof RecordEnvelope>;

// =============================================================================
// State machines
// =============================================================================

export const LeadStage = z.enum([
  "discovered",
  "qualified",
  "rejected",
  "contacts_found",
  "outreach_started",
  "audit_accepted",
  "audit_declined",
  "audit_completed",
  "profile_complete",
  "solutions_drafted",
  "offers_ready",
  "offers_sent",
  // Closed from any open stage, with a reason (pipeline-50-plan.md, #44).
  "lost",
]);
export type LeadStage = z.infer<typeof LeadStage>;

export const ContactStage = z.enum([
  "found",
  "selected_for_outreach",
  "messaged",
  "responded",
  "audit_accepted",
  "audit_declined",
  "audit_done",
  "offers_sent",
]);
export type ContactStage = z.infer<typeof ContactStage>;

// =============================================================================
// Entity payloads (what sits inside envelope.payload)
// =============================================================================

const NormalizedString = z.object({
  raw: z.string(),
  normalized: z.string(),
});

export const BusinessPayload = z.object({
  name: NormalizedString,
  country: z.string().length(2).nullable(),
  sub_jurisdiction: z.string().nullable(),
  legal_suffix: z.string().nullable(),
  domain: NormalizedString.nullable(),
  /** "manual" = set by a person, "removed" = cleared by a person. Absent = automated (src/core/website.ts). */
  domain_source: z.string().nullable().optional(),
  industry: z.string().nullable(),
  employees_estimate: z.number().int().nullable(),
  employees_range: z.string().nullable(),
  national_ids: z.record(z.string(), z.string().nullable()).default({}),
  canonical_key: z.string().nullable(),
  source_ids: z.record(z.string(), z.string()).default({}),
  // Optional enrichment (RO: ANAF city, MFP CAEN + financials). Older ledger
  // records predate these, so they stay optional.
  caen: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  revenue_ron: z.number().nullable().optional(),
  profit_ron: z.number().nullable().optional(),
  // Provenance of employees_estimate / revenue_ron / profit_ron: "anaf" | "mfp" | "listafirme",
  // and the fiscal year they describe. Written by convex leads:repairFigures / _syncFigures.
  employees_source: z.string().nullable().optional(),
  employees_year: z.number().int().nullable().optional(),
  /** The company's own number from ANAF, in E.164. See src/core/company_line.ts. */
  company_phone: z.string().nullable().optional(),
  /** Where the lead came from (src/core/lead_source.ts). Set once, on creation. */
  lead_source: z.string().nullable().optional(),
});
export type BusinessPayload = z.infer<typeof BusinessPayload>;

export const ContactKind = z.enum(["person", "role_inbox", "company_line"]);
export type ContactKind = z.infer<typeof ContactKind>;

export const EmailStatus = z.enum(["verified", "unverified_catchall", "unverified", "invalid"]);
export type EmailStatus = z.infer<typeof EmailStatus>;

export const ContactPayload = z.object({
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  last_name_obfuscated: z.string().nullable(),
  full_name: NormalizedString.nullable(),
  title: z.string().nullable(),
  seniority: z.string().nullable(),
  email: NormalizedString.nullable(),
  linkedin_url: NormalizedString.nullable(),
  phone_e164: z.string().nullable(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  country: z.string().length(2).nullable(),
  is_role_email: z.boolean().default(false),
  has_email: z.boolean().default(false),
  has_phone: z.boolean().default(false),
  linked_lead_ids: z.array(z.string()).default([]),
  chosen_lead_id: z.string().nullable().default(null),
  source_ids: z.record(z.string(), z.string()).default({}),
  // Sub-phase C (plan.md 3.9). Optional: older records predate them.
  /** "person" = a named human; "role_inbox" = a department address with no person behind it; "company_line" = ANAF's number for the company. */
  kind: ContactKind.optional(),
  /** Key into config/factory_titles.json (maintenance, supply_chain, …) or "general". */
  role_group: z.string().nullable().optional(),
  /** Which contact source found this contact (website, serp_xray, role_inbox, …). */
  discovery_source: z.string().nullable().optional(),
  email_status: EmailStatus.nullable().optional(),
  /** Page or search result the contact was read from. */
  evidence_url: z.string().nullable().optional(),
  /** The search service that found this contact, or "saved" for a stored answer. */
  search_engine: z.string().nullable().optional(),
  /** Where the address came from, which decides whether it's checked (src/core/email_check.ts). */
  email_origin: z.enum(["published", "guessed_site_pattern", "guessed_common", "reply", "manual"]).nullable().optional(),
  /** The address the last check was about, and when. A result only counts for that address. */
  email_checked_email: z.string().nullable().optional(),
  email_checked_at: z.string().nullable().optional(),
  /** A person picked this contact for the lead's outreach. */
  outreach_picked_at: z.string().nullable().optional(),
  /** Someone said this isn't the right person. Not picked for outreach unless a person picks them again. */
  wrong_person_at: z.string().nullable().optional(),
  /** Company lines only: the lead's company name, shown as the contact's name. */
  company_name: z.string().nullable().optional(),
});
export type ContactPayload = z.infer<typeof ContactPayload>;

/** Lead ledger kind "contact_discovery": one record per discover-contacts run. */
export const ContactDiscoveryPayload = z.object({
  domain: z.string().nullable(),
  domain_source: z.string().nullable(),
  domain_confidence: z.enum(["high", "medium", "low"]).nullable(),
  /** e.g. hiring_for_maintenance, role_unfilled_internally:maintenance */
  facts: z.array(z.string()).default([]),
  /** role_group → found | inbox | unfilled */
  coverage: z.record(z.string(), z.enum(["found", "inbox", "unfilled"])).default({}),
  general_phones: z.array(z.string()).default([]),
  search_queries: z.number().int().nonnegative(),
  sources_run: z.array(z.string()).default([]),
});
export type ContactDiscoveryPayload = z.infer<typeof ContactDiscoveryPayload>;

export const StageTransitionPayload = z.object({
  from: z.string().nullable(),
  to: z.string(),
  reason: z.string().nullable().default(null),
  /** For `to: "lost"` (#44): src/core/lead_outcomes.ts LOST_REASONS, and the person's words. */
  lost_reason: z.string().optional(),
  lost_note: z.string().nullable().optional(),
});
export type StageTransitionPayload = z.infer<typeof StageTransitionPayload>;

export const NeedPayload = z.object({
  text: z.string(),
  normalized_text: z.string(),
  tags: z.array(z.string()).default([]),
  rationale: z.string().nullable().default(null),
  /** True when generated by the simulated (mock) audit, not heard from the client. */
  mock: z.boolean().optional(),
  /** Audit question (auditQuestions.qid) whose mock answer produced this need. */
  from_question_id: z.string().optional(),
});
export type NeedPayload = z.infer<typeof NeedPayload>;

export const SolutionPayload = z.object({
  title: z.string(),
  pitch: z.string(),
  addresses_need_ids: z.array(z.string()).default([]),
  rationale: z.string().nullable().default(null),
});
export type SolutionPayload = z.infer<typeof SolutionPayload>;

export const OutreachPayload = z.object({
  channel: z.enum(["email", "linkedin", "whatsapp", "phone_script"]),
  draft: z.string(),
  subject: z.string().nullable().default(null),
  status: z.enum(["pending_review", "ready_to_send_manual", "sent", "replied", "bounced", "no_response", "skipped"]),
  sent_at: z.iso.datetime().nullable().default(null),
  target_url: z.string().nullable().default(null),
  related_outreach_id: z.string().nullable().default(null),
  // Older records don't have these. A missing `step` means the first message.
  // offer_followup: a follow-up to sent offers (pipeline-50-plan.md, #40), its own step 1–2.
  message_kind: z.enum(["outreach", "offer", "offer_followup"]).optional(),
  step: z.number().int().min(0).max(2).optional(),
  variant_id: z.string().nullable().optional(),
  template_id: z.string().nullable().optional(),
  /** messageTemplates version the draft was written with (templates-plan.md §3b), so results split by version. */
  template_version: z.number().int().nullable().optional(),
  /** Written with the template edited for this draft (templates-plan.md §3e); the template itself is unchanged. */
  template_modified: z.boolean().optional(),
  template_override: z.object({ structure: z.string(), minWords: z.number(), maxWords: z.number() }).optional(),
  prompt_version: z.string().nullable().optional(),
  resend_id: z.string().nullable().optional(),
  /** Which service sent it; missing on older rows = Resend. */
  provider: z.enum(["resend", "smtp"]).optional(),
  /** The sending service's id for this email. */
  provider_message_id: z.string().nullable().optional(),
  message_id: z.string().nullable().optional(),
  /** The legal footer added at send time, kept apart so timelines show the message itself. */
  footer: z.string().nullable().optional(),
  /** Sent in test mode: it went to `test_to`, not the contact (revisit-steps-plan.md, C). */
  test: z.boolean().optional(),
  /** Offer emails: `solutionId@updatedAt` of each PDF attached, so a later send can skip them. */
  offer_keys: z.array(z.string()).optional(),
  test_to: z.string().nullable().optional(),
  /** Things a reviewer should look at (pipeline-50-plan.md, #19): "generic" = still unspecific after one redraft. */
  review_flags: z.array(z.string()).optional(),
});
export type OutreachPayload = z.infer<typeof OutreachPayload>;

export const EnrichedPerson = z.object({
  email: z.string().nullable().default(null),
  emailStatus: z.string().nullable().default(null),
  personalEmails: z.array(z.string()).default([]),
  workEmails: z.array(z.string()).default([]),
  directPhone: z.string().nullable().default(null),
  mobilePhone: z.string().nullable().default(null),
  workPhone: z.string().nullable().default(null),
  firstName: z.string().nullable().default(null),
  lastName: z.string().nullable().default(null),
  title: z.string().nullable().default(null),
  seniority: z.string().nullable().default(null),
  linkedInUrl: z.string().nullable().default(null),
  city: z.string().nullable().default(null),
  state: z.string().nullable().default(null),
  country: z.string().nullable().default(null),
  companyName: z.string().nullable().default(null),
  companyDomain: z.string().nullable().default(null),
  companyIndustry: z.string().nullable().default(null),
  companySize: z.number().int().nullable().default(null),
  nationalIds: z.record(z.string(), z.string()).default({}),
  enrichmentProvider: z.string(),
  enrichmentDate: z.iso.datetime(),
  sourceId: z.string().nullable().default(null),
});
export type EnrichedPerson = z.infer<typeof EnrichedPerson>;

export const EnrichmentAttemptPayload = z.object({
  provider: z.string(),
  operation: z.enum(["email_enrich", "phone_enrich", "full_enrich"]),
  succeeded: z.boolean(),
  reason: z.string().nullable().default(null),
  duration_ms: z.number().int().nonnegative(),
  idempotency_key: z.string(),
  enriched: EnrichedPerson.nullable().default(null),
});
export type EnrichmentAttemptPayload = z.infer<typeof EnrichmentAttemptPayload>;

export const PendingPhoneEnrichmentPayload = z.object({
  provider: z.string(),
  provider_person_id: z.string().nullable(),
  contact_id: z.string(),
  lead_id: z.string(),
  requested_at: z.iso.datetime(),
  idempotency_key: z.string(),
  status: z.enum(["pending", "received", "timed_out", "cancelled"]),
  phone_e164: z.string().nullable().default(null),
  raw_webhook: z.unknown().optional(),
});
export type PendingPhoneEnrichmentPayload = z.infer<typeof PendingPhoneEnrichmentPayload>;

export const IndustryProfilePayload = z.object({
  slug: z.string(),
  display_name: z.string(),
  aliases: z.array(z.string()).default([]),
  country: z.string().length(2).nullable().default(null),
  sub_jurisdiction: z.string().nullable().default(null),
  version: z.number().int().positive(),
  common_processes: z.array(z.string()).default([]),
  common_kpis: z.array(z.object({
    name: z.string(),
    typical_target: z.string().nullable().default(null),
    note: z.string().nullable().default(null),
  })).default([]),
  regulatory_context: z.array(z.object({
    name: z.string(),
    kind: z.enum(["standard", "regulation", "certification", "custom"]).default("standard"),
    note: z.string().nullable().default(null),
  })).default([]),
  common_pains: z.array(z.object({
    text: z.string(),
    severity: z.enum(["low", "medium", "high"]).default("medium"),
    tags: z.array(z.string()).default([]),
  })).default([]),
  buying_triggers: z.array(z.string()).default([]),
  language_notes: z.object({
    primary: z.string().default("en"),
    secondary: z.string().nullable().default(null),
    vocabulary: z.array(z.object({ term_en: z.string(), term_local: z.string() })).default([]),
  }).default({ primary: "en", secondary: null, vocabulary: [] }),
  sources: z.array(z.string()).default([]),
  generated_from: z.string().nullable().default(null),
  // Hand-written profiles have no model call, so these default instead of being required.
  prompt_version: z.string().default("manual"),
  model: z.string().default("none"),
  inputs_hash: z.string().default(""),
  // --- Industry page (all defaulted, so profiles written before these existed still parse) ---
  /** 2-digit CAEN divisions ("25") or 4-digit classes ("2511") this profile applies to. */
  caen_codes: z.array(z.string().regex(/^\d{2}(\d{2})?$/, "CAEN code must be 2 or 4 digits")).default([]),
  /**
   * Production equipment typical of this industry (seap-equipment-plan.md §4.1): ids from
   * config/equipment_taxonomy.json. The baseline of the equipment prediction, never evidence.
   * Unknown ids are dropped by src/core/equipment.ts cleanTypicalEquipment.
   */
  typical_equipment: z.array(z.object({
    id: z.string(),
    likelihood: z.enum(["high", "medium", "low"]).default("medium"),
  })).default([]),
  /** Only "active" profiles are used for leads. AI and imported profiles start as "draft". */
  /** active = used for leads. draft and archived are both "inactive"; archived also takes older live versions out. */
  status: z.enum(["draft", "active", "archived"]).default("active"),
  /** Who wrote this version. Older records without it are inferred from model/actor (see industryOrigin). */
  origin: z.enum(["manual", "ai", "import", "ai_extract"]).optional(),
  notes: z.string().nullable().default(null),
});
export type IndustryProfilePayload = z.infer<typeof IndustryProfilePayload>;

export const WebhookEventPayload = z.object({
  provider: z.string(),
  route: z.string(),
  received_at: z.iso.datetime(),
  verified: z.boolean(),
  reason: z.string().nullable().default(null),
  body: z.unknown(),
});
export type WebhookEventPayload = z.infer<typeof WebhookEventPayload>;

export const CreditLedgerPayload = z.object({
  type: z.enum(["debit", "topup", "refund"]),
  amount: z.number(),  // allow fractional credits (listafirme uses 0.03, 0.06, etc.)
  provider: z.string().nullable(),
  operation: z.enum(["email_enrich", "phone_enrich", "full_enrich", "topup", "refund"]).nullable(),
  lead_id: z.string().nullable().default(null),
  contact_id: z.string().nullable().default(null),
  idempotency_key: z.string().nullable().default(null),
});

// =============================================================================
// Jurisdiction config
// =============================================================================

export const JurisdictionRule = z.object({
  sub_jurisdiction: z.object({
    required: z.boolean(),
    field: z.string().optional(),
    source: z.string().optional(),
  }),
  national_unique_ids: z.array(z.string()),
  notes: z.string().optional(),
});
export type JurisdictionRule = z.infer<typeof JurisdictionRule>;

export const JurisdictionConfig = z.record(z.string().length(2), JurisdictionRule);
export type JurisdictionConfig = z.infer<typeof JurisdictionConfig>;

// =============================================================================
// Projection shapes (cached, rebuildable)
// =============================================================================

export const ConfidenceBucket = z.enum(["confident", "review", "weak"]);
export type ConfidenceBucket = z.infer<typeof ConfidenceBucket>;

export const ViewEntry = z.object({
  id: z.string(),
  entity: z.enum(["lead", "contact"]),
  summary: z.string(),
  bucket: ConfidenceBucket,
  reason: z.string().nullable().default(null),
  candidate_match_id: z.string().nullable().default(null),
  stage: z.string().nullable().default(null),
  created_at: z.iso.datetime(),
});
export type ViewEntry = z.infer<typeof ViewEntry>;

export const ViewFile = z.object({
  generated_at: z.iso.datetime(),
  count: z.number().int().nonnegative(),
  entries: z.array(ViewEntry),
});
export type ViewFile = z.infer<typeof ViewFile>;
