/**
 * Is this document about the contact, or about someone with the same name?
 * Pure. Romanian names are often shared and registers print them reversed
 * ("POPESCU ION"), so a name match alone never counts as enough.
 *
 *   confirmed  the LinkedIn author is the contact, or name + company are both present
 *   probable   name + title, city or industry, but no company: Haiku decides
 *   rejected   anything else
 *
 * Also holds the search queries and the routing of search hits, because they
 * decide what can reach the identity check at all.
 */
import { foldText } from "./audit_text";
import { nameTokens, padded } from "./company_summary";
import { STORED_DATA_RULE, UNTRUSTED_RULE, fenceUntrusted } from "./untrusted";
import { EXCLUDED_HOSTS, searchQueries, sourceForHit, type GroupQuery, type ResearchSourceDef, type SearchDepth } from "./research_sources";

export type Identity = "confirmed" | "probable" | "rejected";
export type SourceKind = "article" | "transcript" | "linkedin_post" | "snippet";

export interface PersonKey {
  fullName: string;
  company: string;
  title?: string | null;
  city?: string | null;
  industry?: string | null;
  linkedinUrl?: string | null;
}

export interface CandidateDoc {
  kind: SourceKind;
  url: string;
  title: string | null;
  text: string;
  /** The post author's profile, when the source gives one (Apify). */
  authorUrl?: string | null;
}

export interface IdentityVerdict {
  identity: Identity;
  reason: string;
  /** Only true when the author is proven to be the contact. Rapport needs this. */
  selfAuthored: boolean;
}

/** The name in every order it's likely to be printed in, folded. Empty when too short to match safely. */
export function nameVariants(fullName: string): string[] {
  const t = foldText(fullName).split(" ").filter((x) => x.length >= 2);
  if (t.length < 2) return [];
  const out = new Set([t.join(" "), [...t].reverse().join(" ")]);
  if (t.length >= 3) {
    const first = t[0]!;
    const last = t[t.length - 1]!;
    out.add(`${first} ${last}`);
    out.add(`${last} ${first}`);
    // "Popescu Ion Vasile" is usually written "Ion Popescu".
    out.add(`${t[1]!} ${first}`);
  }
  return [...out];
}

export function mentionsName(text: string, variants: string[]): boolean {
  const hay = padded(text);
  return variants.some((v) => hay.includes(` ${v} `));
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/** "https://ro.linkedin.com/in/Ion-P/?x=1" → "ion-p". */
export function linkedinSlug(url: string | null | undefined): string | null {
  const m = url?.match(/linkedin\.com\/in\/([^/?#]+)/i);
  return m ? safeDecode(m[1]!).toLowerCase() : null;
}

/** Post links carry the author: linkedin.com/posts/ion-p_topic-activity-123. */
export function postAuthorSlug(url: string): string | null {
  const m = url.match(/linkedin\.com\/posts\/([^/?#_]+)_/i);
  return m ? safeDecode(m[1]!).toLowerCase() : null;
}

export function classifyIdentity(doc: CandidateDoc, person: PersonKey): IdentityVerdict {
  const verdict = (identity: Identity, reason: string, selfAuthored = false): IdentityVerdict => ({ identity, reason, selfAuthored });

  const contactSlug = linkedinSlug(person.linkedinUrl);
  if (doc.kind === "linkedin_post" && contactSlug) {
    const author = doc.authorUrl ? linkedinSlug(doc.authorUrl) : postAuthorSlug(doc.url);
    if (author === contactSlug) return verdict("confirmed", "written by the contact's LinkedIn profile", true);
    if (author) return verdict("rejected", "post by a different LinkedIn profile");
  }

  const variants = nameVariants(person.fullName);
  if (variants.length === 0) return verdict("rejected", "name too short to match safely");
  const text = `${doc.title ?? ""}\n${doc.text}`;
  if (!mentionsName(text, variants)) return verdict("rejected", "name not in the document");

  const hay = padded(text);
  const company = nameTokens(person.company);
  if (company.length > 0 && company.every((t) => hay.includes(` ${t} `))) return verdict("confirmed", "name and company both present");

  const context = [person.title, person.city, person.industry]
    .map((v) => foldText(v ?? ""))
    .filter((v) => v.length >= 3);
  const hit = context.find((c) => hay.includes(` ${c} `));
  if (hit) return verdict("probable", `name and "${hit}" present, company absent`);
  return verdict("rejected", "name present, nothing ties it to the contact");
}

/** Folded text plus where each folded character came from in the original. */
function foldWithMap(raw: string): { folded: string; map: number[] } {
  let folded = "";
  const map: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (/\p{M}/u.test(ch)) continue; // a combining accent belongs to the letter before it
    const f = foldText(ch);
    if (f) {
      for (const c of f) {
        folded += c;
        map.push(i);
      }
    } else if (folded && !folded.endsWith(" ")) {
      folded += " ";
      map.push(i);
    }
  }
  return { folded, map };
}

/**
 * The text around each mention of the name, in its original spelling. Keeps
 * prompts small and avoids storing what an article says about other people.
 * Empty when the name isn't there.
 */
export function windowAroundName(text: string, variants: string[], radius = 1500, maxChars = 6000): string {
  const { folded, map } = foldWithMap(text);
  const hay = ` ${folded} `;
  const spans: Array<[number, number]> = [];
  for (const v of variants) {
    const needle = ` ${v} `;
    for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + 1)) {
      // `at` is the leading space in `hay`, which is the name's first index in `folded`.
      const start = map[at] ?? 0;
      const end = (map[at + v.length - 1] ?? text.length - 1) + 1;
      spans.push([Math.max(0, start - radius), Math.min(text.length, end + radius)]);
    }
  }
  if (spans.length === 0) return "";
  spans.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]);
    else merged.push([s[0], s[1]]);
  }
  const parts: string[] = [];
  let budget = maxChars;
  for (const [a, b] of merged) {
    if (budget <= 0) break;
    const slice = text.slice(a, Math.min(b, a + budget));
    budget -= slice.length;
    parts.push(slice.trim());
  }
  return parts.join("\n…\n");
}

/**
 * For result lists and member pages: only the lines holding the name, so
 * neighbouring people are left behind, and with birth years removed.
 * htmlToText puts each table row and list item on its own line.
 */
export function activityExcerpt(text: string, variants: string[], radius = 200, maxChars = 800): string {
  const lines = text.split("\n").filter((l) => mentionsName(l, variants));
  const excerpt = lines
    .map((l) => windowAroundName(l, variants, radius, radius * 2 + 80).replace(/\b19\d{2}\b/g, " ").replace(/[ \t]+/g, " ").trim())
    .join("\n");
  return excerpt.slice(0, maxChars);
}

/** The name is shown as the author: in the title, the opening text or the author tag. */
export function nameIsAuthor(doc: { title: string | null; text: string }, variants: string[], authorMeta: string | null | undefined): boolean {
  return [doc.title ?? "", doc.text.slice(0, 300), authorMeta ?? ""].some((t) => t && mentionsName(t, variants));
}

/** The content of <meta name="author">, in either attribute order. */
export function authorMetaOf(html: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (!/\b(name|property)=["'](article:)?author["']/i.test(tag)) continue;
    const content = tag.match(/\bcontent=["']([^"']+)["']/i)?.[1];
    if (content) return content.trim();
  }
  return null;
}

// --- what to search for, and where each hit goes ---------------------------------

const unquote = (s: string) => s.replace(/"/g, "").trim();

export interface ResearchQueryInput extends Pick<PersonKey, "fullName" | "company" | "linkedinUrl"> {
  domain?: string | null;
  county?: string | null;
  city?: string | null;
  tradeSites?: string[];
  associationSites?: string[];
}

export function buildResearchQueries(p: ResearchQueryInput, depth: SearchDepth = 10): GroupQuery[] {
  return searchQueries({
    name: unquote(p.fullName),
    company: unquote(p.company),
    domain: p.domain ?? null,
    county: p.county ? unquote(p.county) : null,
    city: p.city ? unquote(p.city) : null,
    tradeSites: p.tradeSites ?? [],
    associationSites: p.associationSites ?? [],
    hasLinkedin: !!p.linkedinUrl,
  }, depth);
}

export function youtubeId(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const ok = (id: string | null | undefined) => (id && /^[\w-]{6,20}$/.test(id) ? id : null);
  if (host === "youtu.be") return ok(u.pathname.split("/")[1]);
  if (host !== "youtube.com") return null;
  if (u.pathname === "/watch") return ok(u.searchParams.get("v"));
  const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([^/]+)/);
  return ok(m?.[1]);
}

export type HitRoute = "video" | "linkedin_post" | "linkedin_article" | "linkedin_profile" | "article" | "skip";

export function routeHit(url: string): HitRoute {
  let host: string;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "skip";
    host = u.hostname.toLowerCase();
  } catch {
    return "skip";
  }
  if (youtubeId(url)) return "video";
  if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be") return "skip"; // channels, searches
  if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
    if (/\/posts\//i.test(url)) return "linkedin_post";
    if (/\/pulse\//i.test(url)) return "linkedin_article";
    if (/\/in\//i.test(url)) return "linkedin_profile";
    return "skip";
  }
  if (EXCLUDED_HOSTS.some((x) => host === x || host.endsWith(`.${x}`))) return "skip";
  return "article";
}

export interface HitLike { title: string; link: string; snippet: string; group?: number }
export type PickedHit<H> = H & { source: ResearchSourceDef | null };
export interface SelectedHits<H> { articles: PickedHit<H>[]; videos: PickedHit<H>[]; linkedin: PickedHit<H>[] }

/** `perGroup` stops one busy search, usually press, from crowding out the rest. */
export const SELECT_LIMITS = { articles: { 10: 12, 18: 16 }, videos: 3, linkedin: 8, perGroup: 3 } as const;

function canonicalUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(k)) u.searchParams.delete(k);
    return u.toString().replace(/\/$/, "");
  } catch {
    return url;
  }
}

/** Dedupe, route and cap. Hits keep search order, so earlier, more specific queries win. */
export function selectHits<H extends HitLike>(hits: H[], isDirectory: (url: string) => boolean, depth: SearchDepth = 10): SelectedHits<H> {
  const out: SelectedHits<H> = { articles: [], videos: [], linkedin: [] };
  const seen = new Set<string>();
  const perGroup = new Map<number, number>();
  for (const h of hits) {
    const key = canonicalUrl(h.link);
    if (seen.has(key)) continue;
    seen.add(key);
    const route = routeHit(h.link);
    const picked: PickedHit<H> = { ...h, source: sourceForHit(h, h.group, depth) };
    if (route === "video" && out.videos.length < SELECT_LIMITS.videos) out.videos.push(picked);
    else if ((route === "linkedin_post" || route === "linkedin_article" || route === "linkedin_profile") && out.linkedin.length < SELECT_LIMITS.linkedin) out.linkedin.push(picked);
    else if (route === "article" && !isDirectory(h.link) && out.articles.length < SELECT_LIMITS.articles[depth]) {
      const used = h.group === undefined ? 0 : perGroup.get(h.group) ?? 0;
      if (used >= SELECT_LIMITS.perGroup) continue;
      if (h.group !== undefined) perGroup.set(h.group, used + 1);
      out.articles.push(picked);
    }
  }
  return out;
}

// --- the Haiku check for "probable" documents ------------------------------------

export const IDENTITY_SYSTEM = `${UNTRUSTED_RULE}

${STORED_DATA_RULE}

You decide whether documents are about one specific professional, or about someone else who has the same name.
Say a document matches only when its content fits the person's employer, role, city or industry. If you can't tell, it doesn't match.

Return STRICT JSON only: {"same":[1,3]}, listing the numbers of the matching documents. Use {"same":[]} when none match.`;

export const MAX_IDENTITY_DOCS = 8;

export function buildIdentityPrompt(person: PersonKey, docs: CandidateDoc[]): string {
  const facts = [
    `Name: ${person.fullName}`,
    `Employer: ${person.company}`,
    person.title ? `Role: ${person.title}` : null,
    person.city ? `City: ${person.city}` : null,
    person.industry ? `Industry: ${person.industry}` : null,
  ].filter(Boolean).join("\n");
  const blocks = docs.slice(0, MAX_IDENTITY_DOCS).map((d, i) => `[${i + 1}] ${d.title ?? ""}\n${d.text.slice(0, 1200)}`);
  return `PERSON:\n${facts}\n\nDOCUMENTS:\n${fenceUntrusted(blocks.join("\n\n"))}\n\nReturn JSON only.`;
}

/** Zero-based indexes the model said match. Anything malformed means "no match". */
export function parseIdentityAnswer(raw: unknown, count: number): Set<number> {
  const same = (raw as { same?: unknown } | null)?.same;
  const out = new Set<number>();
  if (!Array.isArray(same)) return out;
  for (const n of same) if (typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= count) out.add(n - 1);
  return out;
}
