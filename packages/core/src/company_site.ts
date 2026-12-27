/**
 * A supplier's own website from a Google search for its name (the import
 * lists "site" as the channel but only a login, not the address). The first
 * result that isn't a company register, a social network or a marketplace,
 * preferring one whose address carries a word of the name. Pure; the user
 * confirms the address in the import preview.
 */
import { foldForSearch } from "./romanian";

export type SearchHit = { link: string; title: string };

/** Sites that list companies, not the company's own site. */
const NOT_OWN_SITE = [
  "listafirme.ro", "termene.ro", "risco.ro", "firme.info", "totalfirme.ro", "romanian-companies.eu", "infocui.ro", "openapi.ro",
  "mfinante.gov.ro", "onrc.ro", "companii.ro", "firmepenet.ro", "ro.kompass.com", "kompass.com", "europages.com", "europages.ro",
  "facebook.com", "linkedin.com", "instagram.com", "youtube.com", "x.com", "twitter.com", "tiktok.com", "wikipedia.org",
  "google.com", "emag.ro", "olx.ro", "amazon.com", "amazon.de", "alibaba.com", "aliexpress.com", "paginiaurii.ro", "cylex.ro",
  "goldenpages.ro", "infobae.com", "glassdoor.com", "ejobs.ro", "bestjobs.eu", "anuntul.ro",
];

/** Words of a company name that say who it is (no "SRL", "SA", "Romania", "Industry"...). */
const FILLER = new Set(["srl", "s.r.l", "sa", "s.a", "romania", "ro", "com", "impex", "grup", "group", "trading", "industry", "industrial", "international", "co", "the", "si", "and", "kereskedelmi", "szolg"]);

export function nameWords(name: string): string[] {
  return foldForSearch(name)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !FILLER.has(w));
}

export function hostOf(link: string): string | null {
  try {
    return new URL(link).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

const listed = (host: string) => NOT_OWN_SITE.some((d) => host === d || host.endsWith(`.${d}`));

/** "https://host" of the most likely own site, or null when no result looks like one. */
export function pickCompanySite(name: string, hits: SearchHit[]): string | null {
  const words = nameWords(name);
  const own = hits.map((h) => hostOf(h.link)).filter((h): h is string => !!h && !listed(h));
  const named = own.find((h) => words.some((w) => h.replace(/[^a-z0-9]/g, "").includes(w)));
  const host = named ?? null;
  return host ? `https://${host}` : null;
}
