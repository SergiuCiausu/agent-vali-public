/**
 * The 30 public sources `contact-research` covers, and the searches that reach
 * them at each depth. Pure.
 *
 * A source says how it's read and what it can prove:
 *   read       "fetch" reads the page; "snippet" keeps to what the search engine shows,
 *              for sites that sit behind a login or refuse plain fetches
 *   authorship "self"     the person may have written it
 *              "about"    someone else wrote it
 *              "activity" a listing of what the person took part in
 */
import { foldText } from "./audit_text";

export type SearchDepth = 10 | 18;
export type Authorship = "self" | "about" | "activity";

export interface ResearchSourceDef {
  id: number;
  label: string;
  searchGroup10: number;
  searchGroup18: number;
  read: "fetch" | "snippet";
  authorship: Authorship;
  /** Characters kept either side of the person's name. */
  windowRadius: number;
  /** Sites this source lives on, as "host" or "host/path". */
  hosts?: string[];
  /** Tells apart sources that share a search and have no site of their own. */
  keywords?: RegExp;
}

const WIDE = 1500;
/** Result lists sit next to other people's data, so very little is kept. */
const NARROW = 200;

export const RESEARCH_SOURCES: ResearchSourceDef[] = [
  { id: 1, label: "Company team bios", searchGroup10: 3, searchGroup18: 4, read: "fetch", authorship: "self", windowRadius: WIDE },
  { id: 2, label: "Company blog or newsletter", searchGroup10: 3, searchGroup18: 4, read: "fetch", authorship: "self", windowRadius: WIDE, keywords: /\b(blog|newsletter|articol\w*)\b/ },
  { id: 3, label: "Personal site or blog", searchGroup10: 4, searchGroup18: 5, read: "fetch", authorship: "self", windowRadius: WIDE },
  { id: 4, label: "Medium", searchGroup10: 4, searchGroup18: 5, read: "fetch", authorship: "self", windowRadius: WIDE, hosts: ["medium.com"] },
  { id: 5, label: "Substack", searchGroup10: 4, searchGroup18: 5, read: "fetch", authorship: "self", windowRadius: WIDE, hosts: ["substack.com"] },
  { id: 6, label: "LinkedIn articles", searchGroup10: 2, searchGroup18: 3, read: "snippet", authorship: "self", windowRadius: WIDE, hosts: ["linkedin.com/pulse"] },
  { id: 7, label: "Goodreads", searchGroup10: 4, searchGroup18: 6, read: "snippet", authorship: "self", windowRadius: WIDE, hosts: ["goodreads.com"] },
  { id: 8, label: "Amazon author pages", searchGroup10: 4, searchGroup18: 6, read: "snippet", authorship: "self", windowRadius: WIDE, hosts: ["amazon.com"] },
  { id: 9, label: "Flickr, Behance", searchGroup10: 4, searchGroup18: 6, read: "fetch", authorship: "self", windowRadius: WIDE, hosts: ["flickr.com", "behance.net"] },
  { id: 10, label: "Ziarul Financiar", searchGroup10: 5, searchGroup18: 7, read: "fetch", authorship: "about", windowRadius: WIDE, hosts: ["zf.ro"] },
  { id: 11, label: "Profit.ro", searchGroup10: 5, searchGroup18: 7, read: "fetch", authorship: "about", windowRadius: WIDE, hosts: ["profit.ro"] },
  { id: 12, label: "Wall-Street.ro", searchGroup10: 5, searchGroup18: 7, read: "fetch", authorship: "about", windowRadius: WIDE, hosts: ["wall-street.ro"] },
  { id: 13, label: "Forbes România", searchGroup10: 5, searchGroup18: 8, read: "fetch", authorship: "about", windowRadius: WIDE, hosts: ["forbes.ro"] },
  { id: 14, label: "Business Review", searchGroup10: 5, searchGroup18: 8, read: "fetch", authorship: "about", windowRadius: WIDE, hosts: ["business-review.eu"] },
  { id: 15, label: "Capital", searchGroup10: 5, searchGroup18: 8, read: "fetch", authorship: "about", windowRadius: WIDE, hosts: ["capital.ro"] },
  { id: 16, label: "Trade magazines", searchGroup10: 6, searchGroup18: 9, read: "fetch", authorship: "about", windowRadius: WIDE },
  { id: 17, label: "County newspapers", searchGroup10: 6, searchGroup18: 10, read: "fetch", authorship: "about", windowRadius: WIDE },
  { id: 18, label: "Conference pages", searchGroup10: 7, searchGroup18: 11, read: "fetch", authorship: "about", windowRadius: WIDE },
  { id: 19, label: "Eventbrite, Meetup", searchGroup10: 7, searchGroup18: 11, read: "fetch", authorship: "about", windowRadius: WIDE, hosts: ["eventbrite.com", "meetup.com"] },
  { id: 20, label: "Podcast notes", searchGroup10: 8, searchGroup18: 13, read: "snippet", authorship: "about", windowRadius: WIDE, hosts: ["open.spotify.com", "podcasts.apple.com"] },
  { id: 21, label: "Guest lectures, advisory boards", searchGroup10: 8, searchGroup18: 14, read: "fetch", authorship: "about", windowRadius: WIDE },
  { id: 22, label: "Webinar pages", searchGroup10: 7, searchGroup18: 12, read: "fetch", authorship: "about", windowRadius: WIDE, keywords: /\b(webinar\w*|seminar online)\b/ },
  { id: 23, label: "Chambers of commerce", searchGroup10: 9, searchGroup18: 15, read: "fetch", authorship: "about", windowRadius: WIDE, hosts: ["ccir.ro"] },
  { id: 24, label: "AmCham, bilateral chambers", searchGroup10: 9, searchGroup18: 15, read: "fetch", authorship: "about", windowRadius: WIDE, hosts: ["amcham.ro"] },
  { id: 25, label: "Sector associations", searchGroup10: 9, searchGroup18: 16, read: "fetch", authorship: "about", windowRadius: WIDE, keywords: /\b(asociati\w*|patronat\w*|federati\w*)\b/ },
  { id: 26, label: "Business awards", searchGroup10: 9, searchGroup18: 16, read: "fetch", authorship: "about", windowRadius: WIDE, keywords: /\b(premi\w*|gala\w*|awards?)\b/ },
  { id: 27, label: "Scholar, ResearchGate, patents", searchGroup10: 10, searchGroup18: 17, read: "snippet", authorship: "about", windowRadius: WIDE, hosts: ["scholar.google.com", "researchgate.net", "patents.google.com"] },
  { id: 28, label: "University alumni", searchGroup10: 10, searchGroup18: 14, read: "fetch", authorship: "about", windowRadius: WIDE, keywords: /\b(absolvent\w*|alumni)\b/ },
  { id: 29, label: "NGO boards, volunteer pages", searchGroup10: 10, searchGroup18: 18, read: "fetch", authorship: "activity", windowRadius: NARROW, keywords: /\b(voluntar\w*|volunteer\w*|consiliu\w* director\w*|fundati\w*|ong|charity)\b/ },
  { id: 30, label: "Race results, club pages", searchGroup10: 10, searchGroup18: 18, read: "fetch", authorship: "activity", windowRadius: NARROW, keywords: /\b(maraton\w*|semimaraton\w*|triatlon\w*|ciclism\w*|marathon\w*|clasament\w*|rezultate)\b/ },
];

/** Never read, even when a general search turns them up. */
export const EXCLUDED_HOSTS = ["reddit.com", "strava.com"];

export interface QueryContext {
  name: string;
  company: string;
  domain?: string | null;
  county?: string | null;
  city?: string | null;
  tradeSites?: string[];
  associationSites?: string[];
  hasLinkedin: boolean;
}

export interface GroupQuery {
  group: number;
  q: string;
}

const siteShape = /^[a-z0-9.-]+\.[a-z]{2,}(\/[\w-]+)?$/i;
const sites = (list: string[] | undefined, max = 3) => (list ?? []).filter((s) => siteShape.test(s)).slice(0, max).map((s) => `site:${s}`);
const anyOf = (terms: string[]) => `(${terms.join(" OR ")})`;

/** The searches for one contact, at most `depth` of them. A search with nothing to target is left out. */
export function searchQueries(c: QueryContext, depth: SearchDepth): GroupQuery[] {
  const n = `"${c.name}"`;
  const co = `"${c.company}"`;
  const own = c.domain && siteShape.test(c.domain) ? `site:${c.domain} ${n}` : null;
  const linkedin = ["site:linkedin.com/posts", "site:linkedin.com/pulse", ...(c.hasLinkedin ? [] : ["site:linkedin.com/in"])];
  const trade = sites(c.tradeSites);
  const assoc = sites(c.associationSites);
  const place = c.county ?? c.city ?? null;

  const queries: Array<string | null> = depth === 10
    ? [
        `${n} ${co}`,
        `${n} ${anyOf(["site:youtube.com", ...linkedin])}`,
        own,
        `${n} ${anyOf(["site:medium.com", "site:substack.com", "site:goodreads.com", "site:amazon.com/author", "site:flickr.com", "site:behance.net", '"blog personal"', '"despre mine"'])}`,
        `${n} ${anyOf(["site:zf.ro", "site:profit.ro", "site:wall-street.ro", "site:forbes.ro", "site:business-review.eu", "site:capital.ro"])}`,
        `${n} ${co} ${anyOf([...trade, "stiri", "ziar", "revista"])}`,
        `${n} ${anyOf(["speaker", "panelist", "webinar", "conferință", "site:eventbrite.com", "site:meetup.com"])}`,
        `${n} ${anyOf(["podcast", "site:open.spotify.com", "site:podcasts.apple.com", '"profesor invitat"', '"consiliu consultativ"', '"guest lecture"'])}`,
        `${n} ${anyOf(["site:ccir.ro", "site:amcham.ro", ...assoc, '"camera de comerț"', "patronat", "asociația", "premiu", "gală"])}`,
        `${n} ${anyOf(["site:researchgate.net", "site:patents.google.com", "site:scholar.google.com", "absolvent", "alumni", "voluntar", '"consiliu director"', "maraton", "semimaraton", "triatlon", "ciclism"])}`,
      ]
    : [
        `${n} ${co}`,
        `${n} site:youtube.com`,
        `${n} ${anyOf(linkedin)}`,
        own,
        `${n} ${anyOf(["site:medium.com", "site:substack.com", '"blog personal"', '"despre mine"'])}`,
        `${n} ${anyOf(["site:goodreads.com", "site:amazon.com/author", "site:flickr.com", "site:behance.net"])}`,
        `${n} ${anyOf(["site:zf.ro", "site:profit.ro", "site:wall-street.ro"])}`,
        `${n} ${anyOf(["site:forbes.ro", "site:business-review.eu", "site:capital.ro"])}`,
        trade.length ? `${n} ${anyOf(trade)}` : `${n} ${co} revista`,
        place ? `${n} "${place}" ${anyOf(["stiri", "ziar", "monitorul"])}` : null,
        `${n} ${anyOf(["speaker", "panelist", "conferință", "site:eventbrite.com", "site:meetup.com"])}`,
        `${n} ${anyOf(["webinar", '"seminar online"'])}`,
        `${n} ${anyOf(["podcast", "site:open.spotify.com", "site:podcasts.apple.com"])}`,
        `${n} ${anyOf(['"profesor invitat"', '"consiliu consultativ"', '"guest lecture"', "absolvent", "alumni"])}`,
        `${n} ${anyOf(["site:ccir.ro", "site:amcham.ro", '"camera de comerț"'])}`,
        `${n} ${anyOf([...assoc, "patronat", "asociația", "premiu", "gală"])}`,
        `${n} ${anyOf(["site:researchgate.net", "site:patents.google.com", "site:scholar.google.com"])}`,
        `${n} ${anyOf(["voluntar", '"consiliu director"', "maraton", "semimaraton", "triatlon", "ciclism"])}`,
      ];

  return queries.flatMap((q, i) => (q ? [{ group: i + 1, q }] : []));
}

function matchesHost(url: URL, pattern: string): boolean {
  const [host, ...path] = pattern.split("/");
  const h = url.hostname.toLowerCase();
  if (h !== host && !h.endsWith(`.${host}`)) return false;
  return path.length === 0 || url.pathname.toLowerCase().startsWith(`/${path.join("/")}`);
}

/**
 * Which source a search hit belongs to: its site first, wherever it was found;
 * then the words on it, among the sources its search covers; then that search's
 * general source. Null means none of them, and it's treated as written by someone else.
 */
export function sourceForHit(hit: { link: string; title: string; snippet: string }, group: number | undefined, depth: SearchDepth): ResearchSourceDef | null {
  let url: URL;
  try {
    url = new URL(hit.link);
  } catch {
    return null;
  }
  const byHost = RESEARCH_SOURCES.find((s) => s.hosts?.some((h) => matchesHost(url, h)));
  if (byHost) return byHost;
  if (group === undefined) return null;
  const inGroup = RESEARCH_SOURCES.filter((s) => (depth === 18 ? s.searchGroup18 : s.searchGroup10) === group);
  const text = foldText(`${hit.link} ${hit.title} ${hit.snippet}`);
  return inGroup.find((s) => s.keywords?.test(text)) ?? inGroup.find((s) => !s.hosts && !s.keywords) ?? null;
}

export interface SectorSites {
  trade?: string[];
  associations?: string[];
}

/** Sector sites for a CAEN code, added to the ones every sector shares. */
export function sectorSites(map: Record<string, SectorSites> | null | undefined, caen: string | null | undefined): Required<SectorSites> {
  const sector = caen ? map?.[caen.padStart(4, "0").slice(0, 2)] : undefined;
  const shared = map?.default;
  return {
    trade: [...(sector?.trade ?? []), ...(shared?.trade ?? [])],
    associations: [...(sector?.associations ?? []), ...(shared?.associations ?? [])],
  };
}
