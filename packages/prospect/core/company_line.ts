/**
 * The company's own phone number from ANAF, kept as a contact labelled "ANAF contact".
 * Shared by Convex, the CLI and the UI. Pure.
 *
 * It isn't a person. It never counts as a contact found and is never drafted to,
 * because WhatsApp drafts go to any contact with a phone, and some of these numbers
 * are mobiles that may be personal. It exists so a person can call the switchboard.
 *
 * It's linked to the lead but never its chosen contact. `contactCount` on the lead
 * row counts chosen contacts, so it stays out of that number by itself.
 */

export const ANAF_CONTACT_LABEL = "Contact ANAF";

interface HasKind { kind?: string | null | undefined }

export function isCompanyLine(c: HasKind | null | undefined): boolean {
  return c?.kind === "company_line";
}

/** Contacts that are people or department inboxes, which is what "has contacts" means. */
export function withoutCompanyLine<T extends { payload?: HasKind | null | undefined; profile?: unknown }>(rows: T[]): T[] {
  return rows.filter((r) => !isCompanyLine((r.payload ?? r.profile) as HasKind | null | undefined));
}

/** Parse ANAF's `telefon` field. It's free text and can hold several numbers, so the first valid one wins. */
export function anafPhone(raw: string | null | undefined): string | null {
  for (const part of (raw ?? "").split(/[,;/|]/)) {
    let d = part.replace(/[^\d+]/g, "");
    if (d.startsWith("+40")) d = d.slice(3);
    else if (d.startsWith("0040")) d = d.slice(4);
    else if (d.startsWith("40") && d.length === 11) d = d.slice(2);
    else if (d.startsWith("0") && d.length === 10) d = d.slice(1);
    // Romanian numbers start 2, 3 (landline) or 7 (mobile).
    if (/^[237]\d{8}$/.test(d)) return `+40${d}`;
  }
  return null;
}

/** One per company: re-runs update it instead of adding a second. */
export function companyLineKey(cui: string): string {
  return `anaf:phone:${String(Number(cui))}`;
}

/** The ledger payload. `linked_lead_ids` is the lead, and `chosen_lead_id` stays null on purpose. */
export function companyLinePayload(a: {
  phone: string; leadId: string; cui: string; city: string | null; county: string | null; companyName: string | null;
}) {
  return {
    first_name: null,
    last_name: null,
    last_name_obfuscated: null,
    full_name: null,
    title: "Telefon companie",
    seniority: null,
    email: null,
    linkedin_url: null,
    phone_e164: a.phone,
    city: a.city,
    state: a.county,
    country: "RO",
    is_role_email: false,
    has_email: false,
    has_phone: true,
    linked_lead_ids: [a.leadId],
    chosen_lead_id: null,
    source_ids: { anaf: companyLineKey(a.cui) },
    kind: "company_line" as const,
    role_group: "general",
    discovery_source: "anaf",
    email_status: null,
    evidence_url: null,
    company_name: a.companyName?.trim() || null,
  };
}

/** What to call a company line: its company, or the generic label while the name is unknown. */
export function companyLineName(c: { company_name?: string | null }): string {
  return c.company_name?.trim() || ANAF_CONTACT_LABEL;
}
