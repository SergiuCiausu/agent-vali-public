/**
 * Rules for a lead's website, shared by Convex, the CLI and the UI. Pure.
 *
 * A website can come from automated sources (listafirme, the domain finder) or
 * from a person. A person's choice wins: `domain_source: "manual"` is never
 * replaced by an automated source, and "removed" keeps the lead without a
 * website until a person sets one.
 */

export type DomainSource = "manual" | "removed";

export interface DomainValue { raw: string; normalized: string }

/** Not the company's own site, and the website reader can't use them. */
const NOT_A_COMPANY_SITE = [
  "facebook.com", "fb.com", "instagram.com", "linkedin.com", "tiktok.com", "youtube.com", "x.com", "twitter.com",
  "google.com", "goo.gl", "wikipedia.org", "olx.ro",
  "listafirme.ro", "termene.ro", "risco.ro", "topfirme.com", "firme.info", "mfinante.gov.ro", "anaf.ro", "onrc.ro",
];

const HOSTNAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

export type CleanedWebsite = { ok: true; domain: string } | { ok: false; error: string };

/** "https://www.Firma.ro/contact?x=1" → "firma.ro". */
export function cleanWebsite(input: string): CleanedWebsite {
  const s = input.trim().toLowerCase();
  if (!s) return { ok: false, error: "Introduceți site-ul companiei." };
  if (/\s/.test(s)) return { ok: false, error: "Adresa unui site nu poate conține spații." };
  const noScheme = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  const host = noScheme.replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/^www\./, "").replace(/\.$/, "");
  if (host.includes("@")) return { ok: false, error: "Pare o adresă de email, nu un site." };
  if (!HOSTNAME.test(host)) return { ok: false, error: "Nu pare o adresă de site. Exemplu: firma.ro" };
  if (NOT_A_COMPANY_SITE.some((d) => host === d || host.endsWith(`.${d}`))) {
    return { ok: false, error: `${host} nu este site-ul propriu al companiei, așa că nu poate fi citit. Adăugați site-ul companiei.` };
  }
  return { ok: true, domain: host };
}

export interface ExistingDomain {
  domain?: DomainValue | null;
  domain_source?: string | null;
}

/**
 * What a re-upsert should store, given the lead's current business record and
 * the incoming domain. Keeps a person's choice, and never lets an empty incoming
 * value erase a website we already know.
 */
export function mergeDomain(
  existing: ExistingDomain | null | undefined,
  incoming: DomainValue | null,
): { domain: DomainValue | null; domain_source?: string } {
  const source = existing?.domain_source ?? undefined;
  const keep = { domain: existing?.domain ?? null, ...(source ? { domain_source: source } : {}) };
  if (source === "manual" || source === "removed") return keep;
  return incoming ? { domain: incoming } : keep;
}

/** The lead has a website of its own. A cached listafirme value that was never saved doesn't count. */
export function hasWebsite(business: ExistingDomain | null | undefined): boolean {
  return !!business?.domain?.normalized;
}

/** True when listafirme's Website field would add nothing: the lead has one, or a person removed it. */
export function websiteKnown(existing: ExistingDomain | null | undefined): boolean {
  return !!existing?.domain?.normalized || existing?.domain_source === "removed";
}

/** Fields to buy for a company: never pay for Website when it's already known. */
export function fieldsToBuy<F extends string>(fields: readonly F[], known: boolean): F[] {
  return known ? fields.filter((f) => f !== "Website") : [...fields];
}

/** What the listafirme button on a lead buys: the website is skipped when it's already known. */
export function listafirmeAction(existing: ExistingDomain | null | undefined, bought: boolean): { label: string; fields: string } {
  const known = websiteKnown(existing);
  return {
    label: `${bought ? "Actualizează" : "Preia"} ${known ? "administratorii" : "site-ul și administratorii"}`,
    fields: known ? "câmpul Administratori" : "câmpurile Administratori + Website",
  };
}
