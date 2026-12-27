/**
 * Job ads from the company's own website (job-postings-plan.md §1 B, phase 2):
 * find the careers page, spot the applicant-tracking system (ATS) it links to,
 * and read that ATS's public feed. Pure: the Convex action does the fetching.
 *
 * Feed shapes checked live 2026-11-14 (fixtures in __fixtures__/jobs/ats_*):
 * Lever, Greenhouse, SmartRecruiters, Recruitee, Teamtailor RSS. Workable and
 * BambooHR returned no jobs for the accounts tried, so their item fields follow
 * their public docs and are read defensively.
 */
import { UNTRUSTED_RULE, fenceUntrusted } from "./untrusted";
import { DESCRIPTION_MAX, fold, htmlToPlain, isoDay, type LdJob } from "./job_postings";

export type Ats = "lever" | "greenhouse" | "smartrecruiters" | "workable" | "recruitee" | "teamtailor" | "bamboohr";

export const ATS_LABELS: Record<Ats, string> = {
  lever: "Lever", greenhouse: "Greenhouse", smartrecruiters: "SmartRecruiters", workable: "Workable",
  recruitee: "Recruitee", teamtailor: "Teamtailor", bamboohr: "BambooHR",
};

export interface AtsHit {
  ats: Ats;
  slug: string;
  feedUrl: string;
}

/** Subdomains that are the ATS's own, never a customer. */
const NOT_A_TENANT = new Set(["www", "api", "app", "apply", "assets", "cdn", "static", "help", "support", "jobs", "careers", "boards", "job-boards", "scripts", "status", "blog"]);

const tenant = (s: string | undefined): string | null => {
  const t = (s ?? "").trim();
  return t && !NOT_A_TENANT.has(t.toLowerCase()) && /^[A-Za-z0-9][A-Za-z0-9_-]{0,80}$/.test(t) ? t : null;
};

const DETECT: Array<{ ats: Ats; re: RegExp; feed: (slug: string) => string }> = [
  { ats: "lever", re: /jobs\.(?:eu\.)?lever\.co\/([A-Za-z0-9._-]+)/i, feed: (s) => `https://api.lever.co/v0/postings/${s}?mode=json` },
  {
    ats: "greenhouse",
    re: /(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board(?:\/js)?\?for=)?([A-Za-z0-9_-]+)/i,
    feed: (s) => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs?content=true`,
  },
  { ats: "smartrecruiters", re: /(?:jobs|careers)\.smartrecruiters\.com\/([A-Za-z0-9_-]+)/, feed: (s) => `https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=100` },
  { ats: "workable", re: /apply\.workable\.com\/(?:j\/)?([A-Za-z0-9_-]+)/i, feed: (s) => `https://apply.workable.com/api/v1/widget/accounts/${s}` },
  { ats: "workable", re: /\/\/([A-Za-z0-9-]+)\.workable\.com/i, feed: (s) => `https://apply.workable.com/api/v1/widget/accounts/${s}` },
  { ats: "recruitee", re: /\/\/([A-Za-z0-9-]+)\.recruitee\.com/i, feed: (s) => `https://${s}.recruitee.com/api/offers/` },
  { ats: "teamtailor", re: /\/\/([A-Za-z0-9-]+)\.teamtailor\.com/i, feed: (s) => `https://${s}.teamtailor.com/jobs.rss` },
  { ats: "bamboohr", re: /\/\/([A-Za-z0-9-]+)\.bamboohr\.com\/(?:careers|jobs)/i, feed: (s) => `https://${s}.bamboohr.com/careers/list` },
];

/**
 * The ATS a page links to or embeds, or null. A careers site hosted by
 * Teamtailor on the company's own domain serves its feed at /jobs.rss there.
 */
export function detectAts(html: string, pageUrl: string): AtsHit | null {
  if (/teamtailor-cdn|content=["']Teamtailor["']/i.test(html)) {
    try {
      const origin = new URL(pageUrl).origin;
      return { ats: "teamtailor", slug: new URL(pageUrl).hostname, feedUrl: `${origin}/jobs.rss` };
    } catch { /* fall through to the links */ }
  }
  for (const d of DETECT) {
    const m = d.re.exec(html);
    const slug = tenant(m?.[1]);
    if (slug) return { ats: d.ats, slug, feedUrl: d.feed(slug) };
  }
  return null;
}

/** Words that mark a careers link, in its URL or its text. */
const CAREERS_RE = /cariere|careers?|locuri[\s_-]+de[\s_-]+munc|angaj[aă]ri|\bjobs?\b|recrutare|al[aă]tur[aă]-te|join[\s_-]+us|posturi[\s_-]+vacante|lucreaz[aă][\s_-]+cu[\s_-]+noi/i;

/**
 * Links on a page that look like the company's careers page: same site (or a
 * subdomain of it, like cariere.firma.ro). External ATS links are found by
 * detectAts instead. At most `max`, in page order.
 */
export function careersLinks(html: string, pageUrl: string, max = 3): string[] {
  let base: URL;
  try { base = new URL(pageUrl); } catch { return []; }
  const site = base.hostname.replace(/^www\./, "");
  const out: string[] = [];
  const re = /<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && out.length < max) {
    const href = m[1]!.trim();
    const text = htmlToPlain(m[2]!).slice(0, 80);
    let u: URL;
    try { u = new URL(href, base); } catch { continue; }
    if (u.protocol !== "https:" && u.protocol !== "http:") continue;
    const host = u.hostname.replace(/^www\./, "");
    if (host !== site && !host.endsWith(`.${site}`)) continue;
    if (!CAREERS_RE.test(decodeURIComponent(u.pathname)) && !CAREERS_RE.test(text)) continue;
    // Skip files and the page itself.
    if (/\.(pdf|docx?|jpe?g|png)$/i.test(u.pathname)) continue;
    const abs = u.toString().replace(/\/$/, "");
    if (abs !== pageUrl.replace(/\/$/, "") && !out.includes(abs)) out.push(abs);
  }
  return out;
}

/** Paths tried when the home page links to no careers page. */
export const CAREERS_PATHS = ["/cariere", "/careers", "/locuri-de-munca", "/angajari", "/jobs"];

// -----------------------------------------------------------------------------
// Feeds
// -----------------------------------------------------------------------------

/** Country markers that are Romania. An unknown country is kept. */
function inRomania(country: unknown): boolean {
  if (typeof country !== "string" || !country.trim()) return true;
  return /^(ro|rou|romania|românia|rumänien|roumanie)$/i.test(country.trim());
}

/** A location that is only a foreign country or region, with no city. */
const FOREIGN_RE = /\b(united states|usa|u\.s\.|united kingdom|uk|germany|deutschland|spain|france|italy|poland|netherlands|ireland|portugal|india|canada|emea|apac|americas|europe)\b/i;

/** "Cluj-Napoca, Romania" → "Cluj-Napoca"; "Remote" → null. */
function cityOf(s: unknown): string | null {
  if (typeof s !== "string") return null;
  const first = s.split(/[,;/|]/)[0]!.trim();
  return first && !/^(remote|hybrid|anywhere|multiple locations)$/i.test(first) ? first : null;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
/** Text that may be HTML, or HTML with its tags entity-escaped (Greenhouse, Teamtailor). */
const plain = (v: unknown): string => {
  const once = htmlToPlain(str(v) ?? "");
  return (/<\/?[a-z][^>]*>/i.test(once) ? htmlToPlain(once) : once).slice(0, DESCRIPTION_MAX);
};

function ad(title: string, o: Partial<LdJob>): LdJob {
  return {
    title, employerName: null, city: null, postedAt: null, expiresAt: null,
    salaryMin: null, salaryMax: null, currency: null, contractType: null, description: "", ...o,
  };
}

export interface AtsAd {
  url: string;
  externalId: string | null;
  ad: LdJob;
}

function rssItems(xml: string): Array<Record<string, string>> {
  const out: Array<Record<string, string>> = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const item: Record<string, string> = {};
    // Leaf tags only, so <tt:city> inside <tt:locations> is found too. Escaped HTML has no raw "<".
    for (const f of m[1]!.matchAll(/<([a-z:]+)>(<!\[CDATA\[[\s\S]*?\]\]>|[^<]*)<\/\1>/gi)) {
      const key = f[1]!.toLowerCase();
      if (!(key in item)) item[key] = f[2]!.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1").trim();
    }
    out.push(item);
  }
  return out;
}

/** The ads in one ATS feed response, in Romania (or with no country). Bad input gives []. */
export function parseAtsFeed(hit: AtsHit, body: string): AtsAd[] {
  if (hit.ats === "teamtailor") {
    return rssItems(body)
      .filter((i) => inRomania(i["tt:country"]))
      .map((i) => ({
        url: i.link ?? hit.feedUrl,
        externalId: i.guid ?? null,
        ad: ad(htmlToPlain(i.title ?? ""), {
          city: str(i["tt:city"]),
          postedAt: isoDay(i.pubdate ? new Date(i.pubdate).toISOString() : null),
          description: plain(i.description),
        }),
      }))
      .filter((a) => a.ad.title);
  }
  let j: unknown;
  try { j = JSON.parse(body); } catch { return []; }
  const rec = (x: unknown) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {});
  const arr = (x: unknown): Array<Record<string, unknown>> => (Array.isArray(x) ? x.map(rec) : []);
  const out: AtsAd[] = [];
  const push = (title: unknown, url: unknown, id: unknown, o: Partial<LdJob>, country?: unknown) => {
    const t = str(title);
    if (!t || !inRomania(country)) return;
    out.push({ url: str(url) ?? hit.feedUrl, externalId: id == null ? null : String(id), ad: ad(t, o) });
  };

  switch (hit.ats) {
    case "lever":
      for (const p of arr(j)) {
        const c = rec(p.categories);
        push(p.text, p.hostedUrl, p.id, {
          city: cityOf(c.location), contractType: str(c.commitment),
          postedAt: typeof p.createdAt === "number" ? new Date(p.createdAt).toISOString().slice(0, 10) : null,
          description: plain(p.descriptionPlain ?? p.description),
        }, p.country);
      }
      break;
    case "greenhouse":
      for (const p of arr(rec(j).jobs)) {
        // Greenhouse has only a location string: "Cluj-Napoca, Romania", "Barcelona, Spain", "United States".
        const loc = str(rec(p.location).name);
        const country = !loc ? undefined
          : /romania|românia/i.test(loc) ? "RO"
          : loc.includes(",") ? loc.split(",").pop()
          : FOREIGN_RE.test(loc) ? loc : undefined;
        push(p.title, p.absolute_url, p.id, {
          city: FOREIGN_RE.test(loc ?? "") && !loc?.includes(",") ? null : cityOf(loc),
          postedAt: isoDay(p.first_published ?? p.updated_at), description: plain(p.content),
        }, country);
      }
      break;
    case "smartrecruiters":
      for (const p of arr(rec(j).content)) {
        const loc = rec(p.location);
        push(p.name, `https://jobs.smartrecruiters.com/${encodeURIComponent(hit.slug)}/${String(p.id ?? "")}`, p.id, {
          city: str(loc.city), postedAt: isoDay(p.releasedDate), contractType: str(rec(p.typeOfEmployment).label),
        }, loc.country);
      }
      break;
    case "workable":
      for (const p of arr(rec(j).jobs)) {
        const loc = rec(arr(p.locations)[0]);
        push(p.title, p.url ?? p.shortlink ?? p.application_url, p.shortcode, {
          city: str(p.city) ?? str(loc.city), postedAt: isoDay(p.published_on ?? p.created_at),
          contractType: str(p.employment_type), description: plain(p.description),
        }, p.country ?? loc.countryCode ?? loc.country);
      }
      break;
    case "recruitee":
      for (const p of arr(rec(j).offers)) {
        if (p.status != null && p.status !== "published") continue;
        push(p.title, p.careers_url, p.id, {
          city: str(p.city), postedAt: isoDay(p.published_at ?? p.created_at),
          description: plain([str(p.description), str(p.requirements)].filter(Boolean).join("\n")),
        }, p.country_code ?? p.country);
      }
      break;
    case "bamboohr":
      for (const p of arr(rec(j).result)) {
        const loc = rec(p.location);
        push(p.jobOpeningName, `https://${hit.slug}.bamboohr.com/careers/${String(p.id ?? "")}`, p.id, {
          city: str(loc.city), contractType: str(p.employmentStatusLabel),
        }, loc.country);
      }
      break;
  }
  return out;
}

// -----------------------------------------------------------------------------
// A careers page with neither JSON-LD nor an ATS: Claude lists the ads
// -----------------------------------------------------------------------------

export const CAREERS_EXTRACT_SYSTEM =
  UNTRUSTED_RULE + " " +
  "You read one Romanian company's careers page. Reply with JSON only: " +
  '{"ads": [{"title": string, "city": string|null, "description": string}]}. ' +
  "List only specific open positions the page advertises, with the title copied exactly as written. " +
  'Leave out general invitations ("trimite-ne CV-ul", "spontaneous application"), internships programs without a role, and anything about other companies. ' +
  "description: duties and requirements in the page's words, at most 1000 characters. If there are no open positions, return {\"ads\": []}. Never invent ads.";

export function buildCareersPrompt(company: string, url: string, text: string): string {
  return `Company: ${company}\nPage: ${url}\n\n${fenceUntrusted(text.slice(0, 12_000))}`;
}

/** Keeps only ads whose title appears on the page. At most 30. */
export function verifyCareersAds(raw: unknown, pageText: string): LdJob[] {
  const list = Array.isArray((raw as { ads?: unknown } | null)?.ads) ? ((raw as { ads: unknown[] }).ads) : [];
  const text = ` ${fold(pageText)} `;
  const out: LdJob[] = [];
  const seen = new Set<string>();
  for (const r of list) {
    const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const title = str(o.title);
    if (!title || title.length > 120) continue;
    const key = fold(title);
    if (!key || seen.has(key) || !text.includes(` ${key} `)) continue;
    seen.add(key);
    out.push(ad(title, { city: str(o.city), description: (str(o.description) ?? "").slice(0, 1000) }));
    if (out.length >= 30) break;
  }
  return out;
}
