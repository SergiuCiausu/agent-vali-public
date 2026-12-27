/**
 * Source #3 (plan.md 3.9) as the first, free step of the CLI `email_enrich`
 * chain: guess the address from the person's name + company domain and confirm
 * the domain takes mail. The address itself is checked when the lead moves to
 * email outreach (src/core/email_check.ts). Pattern logic is shared with the
 * Convex discovery job via convex/cs_names.ts so both sides guess the same way.
 */
import { resolveMx } from "node:dns/promises";
import { emailCandidates } from "../core/cs_names";
import { EnrichedPerson } from "../core/schemas";
import { nowIso } from "../core/ids";
import type { EnrichmentProvider } from "./enrichment_types";

async function acceptsMail(domain: string): Promise<boolean> {
  try {
    return (await resolveMx(domain)).length > 0;
  } catch {
    return false;
  }
}

export const emailPatternProvider: EnrichmentProvider = {
  name: "email_pattern",
  tier: "free",
  costFor(op) {
    return op === "email_enrich" ? 0 : null;
  },
  canAttempt(c, op) {
    return op === "email_enrich" && !!c.domain && !!c.first_name && !!c.last_name;
  },
  async attempt(c, _op, _opts) {
    const fullName = `${c.first_name} ${c.last_name}`;
    const email = emailCandidates(fullName, c.domain!, 1)[0];
    if (!email) return { succeeded: false, reason: "no_candidate", enriched: null };
    if (!(await acceptsMail(c.domain!))) return { succeeded: false, reason: "no_mail_server", enriched: null };
    return {
      succeeded: true,
      reason: null,
      enriched: EnrichedPerson.parse({
        email,
        emailStatus: "unverified",
        workEmails: [email],
        firstName: c.first_name,
        lastName: c.last_name,
        title: c.title,
        companyName: c.company_name,
        companyDomain: c.domain,
        enrichmentProvider: "email_pattern",
        enrichmentDate: nowIso(),
      }),
    };
  },
};
