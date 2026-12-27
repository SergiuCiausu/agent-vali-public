"use node";
/**
 * Queued script `job-postings` (per lead): finds the job ads the company has
 * open (job-postings-plan.md, phases 1 and 2). `job-postings-bulk` (actions_jobPostingsBulk.ts) runs it over many leads.
 *
 *   1. ANOFM's public vacancy API, asked by CUI: free, exact.
 *   2. The company's own site (phase 2): the ATS feed it links to (Lever,
 *      Greenhouse, SmartRecruiters, Workable, Recruitee, Teamtailor, BambooHR),
 *      else JobPosting JSON-LD on its careers page, else Claude Haiku reads it.
 *   3. The job boards, through the free search pool: keeps the ad URLs, reads
 *      each ad's JobPosting JSON-LD (BestJobs: its page data), and Claude Haiku
 *      reads OLX, which has neither. Only ads whose employer is the lead are kept.
 *      eJobs answers Convex's servers with a Cloudflare 403 (checked 2026-11-14),
 *      so its ads are counted and reported, not read.
 *
 * The contact person on ANOFM ads becomes a contact candidate (source
 * "job_posting", HR group) through contactDiscovery.upsertDiscoveredContact,
 * like any discovered contact: legitimate interest, Art. 14 notice at first
 * contact. It is never stored on the ad or in the ANOFM cache. Doesn't change
 * the lead's stage.
 */
import { internalAction, type ActionCtx } from "../_readOnly";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import { makeConvexRunCtx, type ConvexRunCtx } from "./_runCtx";
import { DEFAULT_ENGINES, SearchBudget, hasSearchKey, webSearch, type EngineConfig } from "./cs_search";
import { askJson, hasLlmKey } from "./cs_llm";
import { fetchPage, htmlToText } from "./cs_html";
import { isPublicWebUrl } from "../../packages/prospect/core/web_url";
import {
  APIFY_JOB_ENV, APIFY_JOB_LIMIT, APIFY_JOB_MAX_CHARGE_USD, fillCompany, normalizeApifyJobs, type ApifyJobSource,
} from "../../packages/prospect/core/job_apify";
import {
  ATS_LABELS, CAREERS_EXTRACT_SYSTEM, CAREERS_PATHS, buildCareersPrompt, careersLinks, detectAts, parseAtsFeed, verifyCareersAds,
  type Ats,
} from "../../packages/prospect/core/job_ats";
import { roleGroupFor, searchableCompanyName, type TitlesConfig } from "./cs_names";
import { roCount } from "../../packages/prospect/core/ro_format";
import {
  ANOFM_API, ANOFM_MAX_PAGES, ANOFM_PORTAL, ANOFM_PAGE_SIZE, JOB_EXTRACT_SYSTEM, NO_JSONLD_HOSTS,
  anofmRequestBody, boardQueries, buildJobExtractPrompt, cuiDigits, dedupeJobs, fromAnofm, fromLdJob, jobAdHost,
  matchEmployer, parseBestJobsNextData, parseJobPostingJsonLd, verifyExtractedAds,
  anofmContacts, type AnofmContact, type AnofmRow, type JobPosting, type LdJob, type RawExtractedAd, type TitleGroupFn,
} from "../../packages/prospect/core/job_postings";

export const DEFAULT_BOARD_QUERIES = 2;
const MAX_BOARD_QUERIES = 4;
export const DEFAULT_AD_FETCHES = 8;
const MAX_AD_FETCHES = 15;
const ANOFM_TIMEOUT_MS = 15_000;
/** ANOFM publishes no rate limit: one request at a time, with a pause between pages. */
const ANOFM_PAUSE_MS = 1_000;
const ANOFM_CACHE_MS = 24 * 3600_000;
const UA = "Mozilla/5.0 (compatible; LeadScout/0.3; job postings)";
/** Undelucram has JobPosting JSON-LD too; added to the configured boards. */
const EXTRA_BOARDS = ["undelucram.ro"];

interface SourcesConfig {
  job_boards?: string[];
  search_engines?: EngineConfig[];
  /** The same gate as the Apify LinkedIn contacts actor. */
  apify_min_employees?: number;
}

type Business = {
  name?: { raw?: string };
  national_ids?: { cui?: string | null };
  city?: string | null;
  sub_jurisdiction?: string | null;
  domain?: { raw?: string; normalized?: string } | null;
  employees_estimate?: number | null;
} | null | undefined;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- 1. ANOFM -------------------------------------------------------------------

/** contacts: only on a fresh fetch. The day's cache holds no personal data, and a cached answer's contacts were saved by the run that fetched it. */
type AnofmResult = { ok: true; postings: JobPosting[]; contacts: AnofmContact[]; total: number; cached: boolean } | { ok: false; reason: string };

/** ANOFM resets about one connection in three (seen 2026-11-14), so a failed request is retried. */
const ANOFM_ATTEMPTS = 3;

async function anofmPage(cui: string, page: number): Promise<{ rows: AnofmRow[]; total: number }> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await anofmPageOnce(cui, page);
    } catch (err) {
      if (attempt >= ANOFM_ATTEMPTS || /^HTTP 4/.test((err as Error).message)) throw err;
      await sleep(ANOFM_PAUSE_MS * 2 * attempt);
    }
  }
}

async function anofmPageOnce(cui: string, page: number): Promise<{ rows: AnofmRow[]; total: number }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ANOFM_TIMEOUT_MS);
  try {
    const res = await fetch(ANOFM_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA },
      body: JSON.stringify(anofmRequestBody(cui, page)),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = (await res.json()) as { rows?: unknown; total?: unknown };
    if (!Array.isArray(j.rows)) throw new Error("răspuns fără rânduri");
    return { rows: j.rows as AnofmRow[], total: typeof j.total === "number" ? j.total : j.rows.length };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Every ANOFM ad for the CUI. The mapped postings are cached for a day (they
 * hold no contact data); the raw rows never leave this function.
 */
async function fromAnofmApi(ctx: ActionCtx, cui: string, titleGroup: TitleGroupFn): Promise<AnofmResult> {
  const key = cuiDigits(cui)!;
  const hit = await ctx.runQuery(internal.prospect.providerCache.getInternal, { provider: "anofm_jobs", key });
  if (hit && Date.now() - hit.fetchedAt <= ANOFM_CACHE_MS) {
    const val = hit.value as { postings: JobPosting[]; total: number };
    return { ok: true, postings: val.postings, contacts: [], total: val.total, cached: true };
  }
  const rows: AnofmRow[] = [];
  let total = 0;
  try {
    for (let page = 1; page <= ANOFM_MAX_PAGES; page++) {
      if (page > 1) await sleep(ANOFM_PAUSE_MS);
      const res = await anofmPage(key, page);
      total = res.total;
      // A guard in case the filter is ever ignored (the unfiltered list is every company's ads).
      rows.push(...res.rows.filter((r) => cuiDigits(String(r.employer_tax_code ?? "")) === key));
      if (res.rows.length < ANOFM_PAGE_SIZE || page * ANOFM_PAGE_SIZE >= total) break;
    }
  } catch (err) {
    return { ok: false, reason: (err as Error).name === "AbortError" ? "nu a răspuns în 15 secunde" : (err as Error).message };
  }
  const postings = rows.map((r) => fromAnofm(r, titleGroup));
  await ctx.runMutation(internal.prospect.providerCache.setInternal, { provider: "anofm_jobs", key, value: { postings, total: rows.length } });
  return { ok: true, postings, contacts: anofmContacts(rows), total: rows.length, cached: false };
}

// --- 2. Job boards ----------------------------------------------------------------

interface BoardResult {
  postings: JobPosting[];
  stats: { queries: number; adUrls: number; fetched: number; jsonLd: number; ai: number; agency: number; otherEmployer: number; blocked: number };
  notes: string[];
}

async function fromBoards(
  ctx: ActionCtx, rc: ConvexRunCtx,
  lead: { legalName: string; shortName: string; city: string | null },
  boards: string[], budget: SearchBudget, maxQueries: number, maxFetches: number, titleGroup: TitleGroupFn,
): Promise<BoardResult> {
  const stats = { queries: 0, adUrls: 0, fetched: 0, jsonLd: 0, ai: 0, agency: 0, otherEmployer: 0, blocked: 0 };
  const notes: string[] = [];

  rc.log("info", "step", { id: "search" });
  const urls: string[] = [];
  for (const q of boardQueries(lead.shortName, lead.legalName, boards, maxQueries)) {
    if (budget.remaining <= 0) break;
    const res = await webSearch(ctx, q, budget);
    stats.queries++;
    for (const h of res.hits) {
      const host = jobAdHost(h.link);
      if (host && !urls.includes(h.link)) urls.push(h.link);
    }
  }
  if (budget.failure) rc.log("warn", "search_failed", { reason: budget.failure });
  if (budget.noEngine && stats.queries === 0) notes.push("Nu mai sunt căutări gratuite disponibile, așa că site-urile de anunțuri au fost omise.");
  stats.adUrls = urls.length;
  rc.log("info", "ad_urls", { count: urls.length, urls: urls.slice(0, 20) });
  if (!urls.length) return { postings: [], stats, notes };
  // eJobs blocks these servers: don't spend the fetch budget on its ads (counted below).
  const ejobs = urls.filter((u) => jobAdHost(u) === "ejobs.ro");
  const readable = urls.filter((u) => jobAdHost(u) !== "ejobs.ro");

  rc.log("info", "step", { id: "fetch" });
  const found: Array<{ url: string; ad: LdJob }> = [];
  const forAi: Array<{ url: string; text: string }> = [];
  // One eJobs ad is still tried, so the note goes away by itself if eJobs stops blocking.
  for (const url of [...readable, ...ejobs.slice(0, 1)].slice(0, maxFetches)) {
    if (await rc.isCancelled()) break;
    const page = await fetchPage(url);
    if (!page || page.status >= 400) {
      if (jobAdHost(url) === "ejobs.ro") stats.blocked++;
      rc.log("info", "ad_unreachable", { url });
      continue;
    }
    stats.fetched++;
    const bestJobs = parseBestJobsNextData(page.html);
    const ads = bestJobs ? [bestJobs] : parseJobPostingJsonLd(page.html);
    if (ads.length) {
      stats.jsonLd++;
      for (const ad of ads) found.push({ url: page.url, ad });
    } else if (NO_JSONLD_HOSTS.some((h) => (jobAdHost(page.url) ?? "").endsWith(h))) {
      forAi.push({ url: page.url, text: htmlToText(page.html) });
    }
  }

  if (forAi.length) {
    rc.log("info", "step", { id: "ai" });
    if (!hasLlmKey()) {
      notes.push(`${roCount(forAi.length, "anunț fără date structurate a rămas necitit", "anunțuri fără date structurate au rămas necitite")}: lipsește cheia Anthropic.`);
    } else {
      const res = await askJson<{ ads?: RawExtractedAd[] }>(ctx, {
        system: JOB_EXTRACT_SYSTEM,
        user: buildJobExtractPrompt(lead.legalName, forAi),
        maxTokens: 4000,
      });
      const kept = verifyExtractedAds(res?.value.ads, forAi);
      stats.ai = kept.length;
      found.push(...kept);
    }
  }

  rc.log("info", "step", { id: "match" });
  const postings: JobPosting[] = [];
  for (const { url, ad } of found) {
    const m = matchEmployer({ legalName: lead.legalName, city: lead.city }, ad.employerName, ad.city);
    if (m === "agency") { stats.agency++; continue; }
    if (!m) { stats.otherEmployer++; rc.log("info", "other_employer", { url, employer: ad.employerName }); continue; }
    postings.push(fromLdJob(ad, url, m, titleGroup));
  }
  if (stats.blocked) {
    stats.blocked = ejobs.length;
    notes.push(`${roCount(ejobs.length, "anunț eJobs din rezultate nu a putut fi citit", "anunțuri eJobs din rezultate nu au putut fi citite")} (eJobs blochează serverul aplicației), deci nu se știe dacă sunt ale companiei.`);
  }
  return { postings, stats, notes };
}

// --- 3. The company's website and its ATS ---------------------------------------

const FEED_TIMEOUT_MS = 15_000;
/** Big employers' Lever feeds run to several MB; a Romanian SME's is a few KB. */
const FEED_MAX_BYTES = 6_000_000;
const MAX_CAREERS_PAGES = 3;

/** JSON or RSS from a public ATS endpoint. Each redirect hop is checked like fetchPage does. */
async function fetchFeed(url: string): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FEED_TIMEOUT_MS);
  try {
    let current = url;
    for (let hop = 0; hop <= 3; hop++) {
      if (!isPublicWebUrl(current)) return null;
      const res = await fetch(current, {
        headers: { "User-Agent": UA, Accept: "application/json, application/rss+xml, application/xml;q=0.9" },
        redirect: "manual",
        signal: ctrl.signal,
      });
      const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
      if (next) { current = new URL(next, current).toString(); continue; }
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      if (buf.byteLength > FEED_MAX_BYTES) return null;
      return new TextDecoder("utf-8").decode(buf);
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface WebsiteResult {
  postings: JobPosting[];
  stats: { pages: number; careers: string | null; ats: Ats | null; feedAds: number; jsonLd: number; ai: number };
  notes: string[];
}

/**
 * Ads on the company's own site: its ATS feed when the site links to one, else
 * JobPosting JSON-LD on the careers page, else Claude Haiku reads that page.
 * The site is the lead's own, so every ad found here matches by "domain".
 */
async function fromWebsite(
  ctx: ActionCtx, rc: ConvexRunCtx, lead: { legalName: string; domain: string }, titleGroup: TitleGroupFn,
): Promise<WebsiteResult> {
  const stats: WebsiteResult["stats"] = { pages: 0, careers: null, ats: null, feedAds: 0, jsonLd: 0, ai: 0 };
  const notes: string[] = [];
  const own = (ads: Array<{ url: string; ad: LdJob; externalId?: string | null }>, kind: "ats" | "website"): JobPosting[] =>
    ads.map(({ url, ad, externalId }) => {
      const p = fromLdJob({ ...ad, employerName: ad.employerName ?? lead.legalName }, url, "domain", titleGroup);
      const s = p.sources[0]!;
      return { ...p, sources: [{ ...s, kind, externalId: externalId ?? s.externalId }] };
    });

  rc.log("info", "step", { id: "website" });
  const home = (await fetchPage(`https://${lead.domain}`)) ?? (await fetchPage(`http://${lead.domain}`));
  if (!home) {
    notes.push(`Site-ul ${lead.domain} nu a putut fi citit.`);
    return { postings: [], stats, notes };
  }
  stats.pages++;
  let hit = detectAts(home.html, home.url);
  const origin = new URL(home.url).origin;
  const linked = careersLinks(home.html, home.url);
  const tries = (linked.length ? linked : CAREERS_PATHS.map((p) => `${origin}${p}`)).slice(0, MAX_CAREERS_PAGES);
  let careers: { url: string; html: string } | null = null;
  for (const url of tries) {
    if (await rc.isCancelled()) break;
    const page = await fetchPage(url);
    if (!page || page.status >= 400) continue;
    stats.pages++;
    // A careers path that redirects home is no careers page.
    if (page.url.replace(/\/$/, "") === home.url.replace(/\/$/, "")) continue;
    careers = { url: page.url, html: page.html };
    hit ??= detectAts(page.html, page.url);
    break;
  }
  stats.careers = careers?.url ?? null;
  rc.log("info", "careers", { domain: lead.domain, careers: stats.careers, ats: hit?.ats ?? null });

  if (hit) {
    stats.ats = hit.ats;
    const body = await fetchFeed(hit.feedUrl);
    if (body == null) {
      notes.push(`Lista de anunțuri ${ATS_LABELS[hit.ats]} a companiei nu a putut fi citită.`);
    } else {
      const ads = parseAtsFeed(hit, body);
      stats.feedAds = ads.length;
      return { postings: own(ads, "ats"), stats, notes };
    }
  }
  if (!careers) return { postings: [], stats, notes };

  const ld = parseJobPostingJsonLd(careers.html);
  if (ld.length) {
    stats.jsonLd = ld.length;
    const url = careers.url;
    return { postings: own(ld.map((ad) => ({ url, ad })), "website"), stats, notes };
  }

  rc.log("info", "step", { id: "careers_ai" });
  if (!hasLlmKey()) {
    notes.push("Pagina de cariere nu a fost citită: lipsește cheia Anthropic.");
    return { postings: [], stats, notes };
  }
  const text = htmlToText(careers.html);
  const res = await askJson<{ ads?: unknown[] }>(ctx, {
    system: CAREERS_EXTRACT_SYSTEM,
    user: buildCareersPrompt(lead.legalName, careers.url, text),
    maxTokens: 3000,
  });
  const ads = verifyCareersAds(res?.value, text);
  stats.ai = ads.length;
  const url = careers.url;
  return { postings: own(ads.map((ad) => ({ url, ad })), "website"), stats, notes };
}

// --- 4. Apify actors (opt-in, phase 3) ------------------------------------------------

/** The actors configured in env, in order. Empty without APIFY_API_TOKEN. */
function apifyJobSources(): ApifyJobSource[] {
  if (!process.env.APIFY_API_TOKEN) return [];
  return (Object.keys(APIFY_JOB_ENV) as ApifyJobSource[])
    .filter((s) => !!process.env[APIFY_JOB_ENV[s].actor] && !!process.env[APIFY_JOB_ENV[s].input]);
}

interface ApifyResult {
  postings: JobPosting[];
  stats: { runs: number; items: number; kept: number; otherEmployer: number; agency: number };
  notes: string[];
}

/**
 * Runs each configured actor once with the company's search name, and keeps the
 * ads whose employer is the lead (the same matchEmployer as the boards). Each run
 * is capped at APIFY_JOB_MAX_CHARGE_USD by Apify itself.
 */
async function fromApify(
  rc: ConvexRunCtx, lead: { legalName: string; shortName: string; city: string | null }, titleGroup: TitleGroupFn,
): Promise<ApifyResult> {
  rc.log("info", "step", { id: "apify" });
  const stats = { runs: 0, items: 0, kept: 0, otherEmployer: 0, agency: 0 };
  const notes: string[] = [];
  const postings: JobPosting[] = [];
  for (const src of apifyJobSources()) {
    if (await rc.isCancelled()) break;
    const env = APIFY_JOB_ENV[src];
    let input: unknown;
    try {
      input = fillCompany(JSON.parse(process.env[env.input] ?? ""), lead.shortName);
    } catch {
      notes.push(`${env.input} nu este JSON valid, așa că ${env.label} a fost omis.`);
      continue;
    }
    const actor = encodeURIComponent(process.env[env.actor] ?? "");
    const params = new URLSearchParams({
      timeout: "120", limit: String(APIFY_JOB_LIMIT), maxItems: String(APIFY_JOB_LIMIT), maxTotalChargeUsd: String(APIFY_JOB_MAX_CHARGE_USD),
    });
    let items: unknown;
    try {
      const resp = await fetch(`https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?${params.toString()}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.APIFY_API_TOKEN ?? ""}` },
        body: JSON.stringify(input),
      });
      stats.runs++;
      if (!resp.ok) { notes.push(`${env.label} a răspuns ${resp.status}.`); continue; }
      items = await resp.json();
    } catch (err) {
      notes.push(`${env.label} nu a răspuns (${(err as Error).message}).`);
      continue;
    }
    const ads = normalizeApifyJobs(items);
    stats.items += Array.isArray(items) ? items.length : 0;
    for (const { url, ad, externalId } of ads) {
      const m = matchEmployer({ legalName: lead.legalName, city: lead.city }, ad.employerName, ad.city);
      if (m === "agency") { stats.agency++; continue; }
      if (!m) { stats.otherEmployer++; continue; }
      const p = fromLdJob(ad, url, m, titleGroup);
      const s = p.sources[0]!;
      postings.push({ ...p, sources: [{ ...s, kind: src === "linkedin_jobs" ? "linkedin" : "apify", externalId: externalId ?? s.externalId }] });
      stats.kept++;
    }
  }
  return { postings, stats, notes };
}

// --- one lead -------------------------------------------------------------------------

function toNum(x: unknown, fallback: number, max: number): number {
  const n = typeof x === "number" ? x : typeof x === "string" ? Number(x) : NaN;
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), max) : fallback;
}

function toBool(x: unknown, fallback: boolean): boolean {
  if (typeof x === "boolean") return x;
  if (x === "true") return true;
  if (x === "false") return false;
  return fallback;
}

interface LeadOpts {
  anofm: boolean;
  /** Save the contact person on ANOFM ads as a contact candidate (default on). */
  anofmContacts?: boolean;
  website: boolean;
  boards: boolean;
  /** Phase 3, off by default: Apify actors, only when the free sources found nothing. */
  apify?: boolean;
  maxQueries: number;
  maxFetches: number;
}

interface LeadOutcome {
  ok: boolean;
  cancelled?: boolean;
  summary: string;
  data: Record<string, unknown> | null;
  searchQueries: number;
  open: number;
  /** False when no source answered for this lead. */
  checked?: boolean;
}

const CANCELLED = "Oprit înainte de salvare. Nu s-a schimbat nimic.";

export async function checkLead(ctx: ActionCtx, rc: ConvexRunCtx, runId: string, leadId: string, o: LeadOpts): Promise<LeadOutcome> {
  const stop = (): LeadOutcome => ({ ok: false, cancelled: true, summary: CANCELLED, data: null, searchQueries: 0, open: 0 });

  // --- load ---------------------------------------------------------------
  rc.log("info", "step", { id: "load" });
  const lead = await ctx.runQuery(internal.prospect.leads.getInternal, { id: leadId });
  const business = lead?.business as Business;
  const legalName = business?.name?.raw?.trim();
  if (!lead || !legalName) {
    return { ok: false, summary: `Leadul ${leadId} nu a fost găsit sau nu are numele companiei.`, data: null, searchQueries: 0, open: 0 };
  }
  const cui = cuiDigits(business?.national_ids?.cui ?? null);
  const domain = business?.domain?.normalized?.trim() || null;
  const shortName = searchableCompanyName(legalName) || legalName;
  const cfg = ((await ctx.runQuery(internal.prospect.config.getInternal, { key: "contact_sources" })) ?? {}) as SourcesConfig;
  const titles = (await ctx.runQuery(internal.prospect.config.getInternal, { key: "factory_titles" })) as TitlesConfig | null;
  const titleGroup: TitleGroupFn = (t) => (titles ? roleGroupFor(t, titles) : null);
  const notes: string[] = [];
  rc.log("info", "lead", { leadId, legalName, cui, domain, anofm: o.anofm, website: o.website, boards: o.boards });

  // --- 1. ANOFM -----------------------------------------------------------
  rc.log("info", "step", { id: "anofm" });
  let anofmPostings: JobPosting[] = [];
  let anofmChecked = false;
  const contactCounts = { created: 0, merged: 0, unchanged: 0, skipped: 0 };
  if (!o.anofm) {
    rc.log("info", "anofm_skipped", { reason: "off" });
  } else if (!cui) {
    notes.push("Leadul nu are CUI, așa că ANOFM a fost omis.");
  } else {
    const res = await fromAnofmApi(ctx, cui, titleGroup);
    if (res.ok) {
      anofmPostings = res.postings;
      anofmChecked = true;
      rc.log("info", "anofm", { ads: res.postings.length, cached: res.cached, contacts: res.contacts.length });
      if (o.anofmContacts !== false && res.contacts.length) {
        rc.log("info", "step", { id: "anofm_contacts" });
        for (const c of res.contacts) {
          // An inbox needs an email; a person needs a name. A bare phone number is left out.
          const kind = c.fullName ? "person" as const : c.email ? "role_inbox" as const : null;
          if (!kind) {
            // Only a phone: the recruiting line, saved like the ANAF company number.
            const r = await ctx.runMutation(internal.prospect.jobPostings.saveRecruitingLineInternal, {
              leadId, cui, phone: c.phone!, runId, city: business?.city ?? null, county: business?.sub_jurisdiction ?? null,
              companyName: legalName, adTitles: c.forAds,
            });
            contactCounts[r === "created" ? "created" : r === "unchanged" ? "unchanged" : "skipped"]++;
            continue;
          }
          const r = await ctx.runMutation(internal.prospect.contactDiscovery.upsertDiscoveredContact, {
            leadUlid: leadId, cui, city: business?.city ?? null, county: business?.sub_jurisdiction ?? null, runId, source: "job_posting",
            contact: {
              kind, fullName: c.fullName,
              title: c.fullName ? `Contact recrutare (anunț ANOFM: ${c.forAds.slice(0, 2).join(", ")})`.slice(0, 160) : null,
              roleGroup: "commercial_finance_hr", email: c.email, emailStatus: c.email ? "unverified" : null,
              phone: c.phone, linkedinUrl: null, evidenceUrl: ANOFM_PORTAL, searchEngine: null, emailOrigin: c.email ? "published" : null,
            },
          });
          contactCounts[r.action]++;
        }
        rc.log("info", "anofm_contacts", contactCounts);
      }
    } else {
      rc.log("warn", "anofm_unavailable", { reason: res.reason });
      notes.push(`ANOFM nu a putut fi interogat (${res.reason}). Anunțurile ANOFM salvate înainte au rămas neschimbate.`);
    }
  }
  if (await rc.isCancelled()) return stop();

  // --- 2. website and ATS -------------------------------------------------
  let site: WebsiteResult | null = null;
  if (!o.website) {
    rc.log("info", "website_skipped", { reason: "off" });
  } else if (!domain) {
    notes.push("Leadul nu are site cunoscut, așa că pagina de cariere a fost omisă.");
  } else {
    site = await fromWebsite(ctx, rc, { legalName, domain }, titleGroup);
    notes.push(...site.notes);
    rc.log("info", "website", site.stats);
  }
  if (await rc.isCancelled()) return stop();

  // --- 3. boards ----------------------------------------------------------
  let board: BoardResult | null = null;
  if (!o.boards) {
    rc.log("info", "boards_skipped", { reason: "off" });
  } else if (!hasSearchKey()) {
    notes.push("Lipsește cheia de căutare, așa că site-urile de anunțuri au fost omise.");
  } else {
    const boards = [...new Set([...(cfg.job_boards ?? ["ejobs.ro", "bestjobs.eu", "hipo.ro", "olx.ro"]), ...EXTRA_BOARDS])]
      // LinkedIn ads need an Apify actor (phase 3); its guest pages aren't read here.
      .filter((b) => !b.startsWith("linkedin.com"));
    const budget = new SearchBudget(o.maxQueries, cfg.search_engines ?? DEFAULT_ENGINES);
    board = await fromBoards(ctx, rc, { legalName, shortName, city: business?.city ?? null }, boards, budget, o.maxQueries, o.maxFetches, titleGroup);
    notes.push(...board.notes);
    rc.log("info", "boards", board.stats);
  }
  if (await rc.isCancelled()) return stop();

  // --- 4. Apify (opt-in) ----------------------------------------------------
  let paid: ApifyResult | null = null;
  const foundFree = anofmPostings.length + (site?.postings.length ?? 0) + (board?.postings.length ?? 0);
  if (o.apify) {
    const minEmployees = cfg.apify_min_employees ?? 50;
    const employees = business?.employees_estimate ?? null;
    if (foundFree > 0) {
      rc.log("info", "apify_skipped", { reason: "free sources found ads" });
    } else if (employees == null || employees < minEmployees) {
      notes.push(`Apify a fost omis: compania are sub ${minEmployees} de angajați (sau numărul nu se știe).`);
    } else if (!apifyJobSources().length) {
      notes.push("Apify a fost omis: nu este configurat (APIFY_API_TOKEN și un actor de anunțuri).");
    } else {
      paid = await fromApify(rc, { legalName, shortName, city: business?.city ?? null }, titleGroup);
      notes.push(...paid.notes);
      rc.log("info", "apify", paid.stats);
    }
  }
  if (await rc.isCancelled()) return stop();

  // --- save ---------------------------------------------------------------
  rc.log("info", "step", { id: "save" });
  const postings = dedupeJobs([...anofmPostings, ...(site?.postings ?? []), ...(board?.postings ?? []), ...(paid?.postings ?? [])]);
  const checked = anofmChecked || (site?.stats.pages ?? 0) > 0 || (board?.stats.queries ?? 0) > 0 || (paid?.stats.runs ?? 0) > 0;
  const saved = await ctx.runMutation(internal.prospect.jobPostings.upsertForLeadInternal, { leadId, runId, postings, anofmChecked, checked });
  const facts = await ctx.runQuery(internal.prospect.jobPostings.hiringFactsInternal, { leadId });

  const fuzzy = postings.filter((p) => p.match === "name_fuzzy").length;
  const parts = [
    roCount(facts.open, "anunț deschis", "anunțuri deschise"),
    anofmChecked ? `ANOFM: ${anofmPostings.length}` : null,
    contactCounts.created + contactCounts.merged ? `contacte din ANOFM: ${contactCounts.created} noi${contactCounts.merged ? `, ${contactCounts.merged} actualizate` : ""}` : null,
    site ? `site-ul companiei${site.stats.ats ? ` (${ATS_LABELS[site.stats.ats]})` : ""}: ${site.postings.length}` : null,
    board ? `site-uri de anunțuri: ${board.postings.length}` : null,
    paid ? `Apify: ${paid.postings.length}` : null,
    saved.created ? `${saved.created} noi` : null,
    saved.expired + saved.gone ? `${saved.expired + saved.gone} închise de la ultima verificare` : null,
  ].filter(Boolean);
  const extra = [
    fuzzy ? `${roCount(fuzzy, "anunț are", "anunțuri au")} doar un nume asemănător: verificați-le.` : null,
    board && board.stats.agency ? `${roCount(board.stats.agency, "anunț de la o agenție de recrutare a fost omis", "anunțuri de la agenții de recrutare au fost omise")}.` : null,
    ...notes,
  ].filter(Boolean);
  return {
    ok: true,
    summary: `${legalName}: ${parts.join(" · ")}.${extra.length ? ` ${extra.join(" ")}` : ""}`,
    data: { leadId, saved, contacts: contactCounts, open: facts.open, facts: facts.facts, anofmChecked, website: site?.stats ?? null, boards: board?.stats ?? null, apify: paid?.stats ?? null },
    searchQueries: board?.stats.queries ?? 0,
    open: facts.open,
    checked,
  };
}

export const run = internalAction({
  args: {
    runId: v.string(),
    opts: v.object({
      leadId: v.string(),
      anofm: v.optional(v.union(v.boolean(), v.string())),
      anofmContacts: v.optional(v.union(v.boolean(), v.string())),
      website: v.optional(v.union(v.boolean(), v.string())),
      boards: v.optional(v.union(v.boolean(), v.string())),
      apify: v.optional(v.union(v.boolean(), v.string())),
      maxBoardQueries: v.optional(v.union(v.number(), v.string())),
      maxAdFetches: v.optional(v.union(v.number(), v.string())),
    }),
  },
  handler: async (ctx, { runId, opts }): Promise<void> => {
    const rc = makeConvexRunCtx(ctx, runId);
    const done = async (status: "ok" | "error" | "cancelled", summary: string, data: unknown = null) => {
      await rc.flush();
      await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, { runId, status, summary, data });
    };
    try {
      const out = await checkLead(ctx, rc, runId, opts.leadId, {
        anofm: toBool(opts.anofm, true),
        anofmContacts: toBool(opts.anofmContacts, true),
        website: toBool(opts.website, true),
        boards: toBool(opts.boards, true),
        apify: toBool(opts.apify, false),
        maxQueries: toNum(opts.maxBoardQueries, DEFAULT_BOARD_QUERIES, MAX_BOARD_QUERIES),
        maxFetches: toNum(opts.maxAdFetches, DEFAULT_AD_FETCHES, MAX_AD_FETCHES),
      });
      await done(out.cancelled ? "cancelled" : out.ok ? "ok" : "error", out.summary, out.data);
    } catch (err) {
      await done("error", (err as Error).message.replace(/^.*Uncaught Error: /, ""));
    }
  },
});

