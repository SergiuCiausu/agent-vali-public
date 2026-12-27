"use node";
/**
 * `discover-contacts` — sub-phase C contact-source waterfall for one lead
 * (plan.md 3.9). Free sources first:
 *
 *   #0 domain finder      search + Claude picks the official site (skipped if known)
 *   #1 website            contact / despre-noi / echipa / cariere pages
 *   #9 department inboxes only the ones the site publishes
 *   #2 LinkedIn X-ray     search-engine snippets only; LinkedIn itself is never fetched
 *   #6 job posts, #7 press, #8 public social pages
 *   #3 email pattern      best guess, unchecked. Hunter runs at outreach (convex/outreachContact.ts)
 *   #4 Apify              gated: employees ≥ apify_min_employees and X-ray found nobody
 *
 * Not here: #5 paid enrichment (the `enrich` script, hot leads only), #10/#11
 * call and referral (human loop, Phase 5), #12 registers (manual spike).
 *
 * Env (Convex): SERPER_API_KEY or BRAVE_SEARCH_API_KEY, ANTHROPIC_API_KEY,
 * optional
 * APIFY_API_TOKEN + APIFY_LINKEDIN_ACTOR + APIFY_LINKEDIN_INPUT.
 * Each missing key skips its sources with a log line; nothing fails.
 */
import { parseGroups, skipsDiscovery } from "../../packages/prospect/core/contact_goals";
import { TIER_LABELS, type Tier } from "../../packages/prospect/core/icp_score";
import { roCount, roNumber } from "../../packages/prospect/core/ro_format";
import { internalAction, type ActionCtx } from "../_readOnly";
import { api, internal } from "../_generated/api";
import { v } from "convex/values";
import { makeConvexRunCtx, type ConvexRunCtx } from "./_runCtx";
import { COUNTY_NAMES } from "./_ro_counties";
import type { SeededCompany } from "./anaf";
import { DEFAULT_ENGINES, SearchBudget, hasSearchKey, webSearch, type EngineConfig, type SearchHit } from "./cs_search";
import { askJson, bindLlmModel, contactSourcesModel, hasLlmKey } from "./cs_llm";
import { modelTierV } from "./_models";
import { UNTRUSTED_RULE, fenceUntrusted } from "../../packages/prospect/core/untrusted";
import { enginesUsed, searchStoppedMessage, searchVia } from "../../packages/prospect/core/search_status";
import { diff, estimateUsd, snapshot } from "./cs_meter";
import { contactLinks, extractEmails, extractPhones, fetchPage, htmlToText } from "./cs_html";
import {
  detectPattern, emailCandidates, emailFromPattern, isRoleLocalPart, normalizeDomain, normalizeLinkedIn,
  normalizePersonName, queryTitles, roleGroupFor, searchableCompanyName, stripDiacritics,
  type EmailPattern, type TitlesConfig,
} from "./cs_names";
import { domainAcceptsMail, type VerifyStatus } from "./cs_verify";
import { isWrongPerson, type EmailOrigin, type OutreachRow } from "../../packages/prospect/core/email_check";
import { NOT_ASKED_ABOUT, PRIORITY_LADDER, effectiveGroup, splitSearchGroups } from "../../packages/prospect/core/role_groups";

const OWNER_GROUP = "ownership_decision_makers";
/** How long a job-postings check stands in for the job-board titles found here. */
const JOBS_FRESH_MS = 14 * 24 * 3600_000;

interface SourcesConfig {
  max_search_queries_per_lead: number;
  max_website_pages: number;
  website_paths: string[];
  xray_role_groups: string[];
  xray_titles_per_group: number;
  role_inboxes: Record<string, string[]>;
  job_boards: string[];
  social_sites: string[];
  apify_min_employees: number;
  /** Search engine rotation, free allowances first (see convex/cs_search.ts). */
  search_engines?: EngineConfig[];
}

type Source = "website" | "serp_xray" | "job_posting" | "press" | "social" | "apify" | "role_inbox";

interface Found {
  kind: "person" | "role_inbox";
  fullName: string | null;
  title: string | null;
  roleGroup: string | null;
  email: string | null;
  emailStatus: VerifyStatus | null;
  phone: string | null;
  linkedinUrl: string | null;
  evidenceUrl: string | null;
  source: Source;
  /** The search service behind this result: an engine, or "saved" for a cached answer. */
  searchEngine?: string | null | undefined;
  emailOrigin?: EmailOrigin | null | undefined;
}

type Business = {
  name?: { raw?: string };
  domain?: { raw?: string; normalized?: string } | null;
  employees_estimate?: number | null;
  national_ids?: Record<string, string | null>;
  caen?: string | null;
  industry?: string | null;
  city?: string | null;
  sub_jurisdiction?: string | null;
};

interface Company {
  cui: string;
  name: string;
  short: string;
  city: string | null;
  county: string | null;
  caen: string | null;
  industry: string | null;
  employees: number | null;
}

const str = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x.trim() : null);

function companyFacts(c: Company): string {
  return [
    `Company: ${c.name} (CUI ${c.cui})`,
    c.city || c.county ? `Location: ${[c.city, c.county].filter(Boolean).join(", ")}, Romania` : null,
    c.industry || c.caen ? `Activity: ${c.industry ?? ""} ${c.caen ? `(CAEN ${c.caen})` : ""}` : null,
    c.employees != null ? `Employees: ${c.employees}` : null,
  ].filter(Boolean).join("\n");
}

function hitsBlock(hits: SearchHit[]): string {
  return fenceUntrusted(hits.map((h, i) => `[${i + 1}] ${h.title}\n${h.link}\n${h.snippet}`).join("\n\n"));
}

function nameTokens(short: string): string[] {
  return stripDiacritics(short).toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length >= 3);
}

function mentionsCompany(text: string, short: string): boolean {
  const t = stripDiacritics(text).toLowerCase();
  const tokens = nameTokens(short);
  return tokens.length > 0 && tokens.every(tok => t.includes(tok));
}

// --- #0 domain ----------------------------------------------------------------

interface WebsiteHarvest {
  people: Found[];
  generalEmails: string[];
  generalPhones: string[];
  hiringRoles: string[];
  pagesRead: number;
}

async function scrapeWebsite(
  ctx: ActionCtx, rc: ConvexRunCtx, c: Company, domain: string, cfg: SourcesConfig, titles: TitlesConfig,
): Promise<WebsiteHarvest> {
  const out: WebsiteHarvest = { people: [], generalEmails: [], generalPhones: [], hiringRoles: [], pagesRead: 0 };
  const home = await fetchPage(`https://${domain}`) ?? await fetchPage(`http://${domain}`);
  if (!home) {
    rc.log("warn", "website_unreachable", { domain });
    return out;
  }
  const origin = new URL(home.url).origin;
  const queue = [home.url, ...contactLinks(home.html, home.url), ...cfg.website_paths.map(p => `${origin}${p}`)];
  const norm = (u: string) => u.replace(/\/$/, "");
  const tried = new Set<string>();
  const kept = new Set<string>();
  const pages: Array<{ url: string; html: string }> = [];
  for (const url of queue) {
    if (pages.length >= cfg.max_website_pages) break;
    if (tried.has(norm(url))) continue;
    tried.add(norm(url));
    const page = url === home.url ? home : await fetchPage(url);
    // Redirects (e.g. /contact → /) can land on a page we already have.
    if (!page || kept.has(norm(page.url))) continue;
    kept.add(norm(page.url));
    pages.push({ url: page.url, html: page.html });
  }
  out.pagesRead = pages.length;

  const emails = new Set<string>();
  const phones = new Set<string>();
  for (const p of pages) {
    extractEmails(p.html).forEach(e => emails.add(e));
    extractPhones(p.html).forEach(ph => phones.add(ph));
  }

  const ai = await askJson<{
    people?: Array<{ full_name?: string; title?: string; email?: string; phone?: string; evidence_url?: string }>;
    general_emails?: string[];
    general_phones?: string[];
    hiring_roles?: string[];
  }>(ctx, {
    system:
      UNTRUSTED_RULE + " " +
      "You extract contact details from a Romanian company's own web pages. Reply with JSON only: " +
      '{"people": [{"full_name": string, "title": string, "email": string | null, "phone": string | null, "evidence_url": string}], ' +
      '"general_emails": string[], "general_phones": string[], "hiring_roles": string[]}. ' +
      "Include only people the pages name with a role at this company. Copy emails and phone numbers exactly as written; " +
      "never invent or guess one. Keep titles in the page's language. general_emails / general_phones are department or " +
      "company-wide contacts (office@, vanzari@, switchboard). hiring_roles are job titles the company is advertising, if any.",
    user:
      `${companyFacts(c)}\n\nAddresses found on the pages: ${[...emails].join(", ") || "none"}\n` +
      `Phones found on the pages: ${[...phones].join(", ") || "none"}\n\n` +
      fenceUntrusted(pages.map(p => `=== ${p.url}\n${htmlToText(p.html).slice(0, 6000)}`).join("\n\n")),
    maxTokens: 3000,
  });

  const onSite = (e: string | null | undefined) => !!e && emails.has(e.toLowerCase());
  if (ai) {
    for (const p of ai.value.people ?? []) {
      const name = str(p.full_name);
      if (!name || normalizePersonName(name).split(" ").length < 2) continue;
      const email = str(p.email)?.toLowerCase() ?? null;
      out.people.push({
        kind: "person",
        fullName: name,
        title: str(p.title),
        roleGroup: roleGroupFor(p.title, titles),
        // Never trust an address the model returned that isn't literally on the site.
        email: onSite(email) ? email : null,
        emailStatus: onSite(email) ? "unverified" : null,
        emailOrigin: onSite(email) ? "published" : null,
        phone: str(p.phone) ? extractPhones(p.phone!)[0] ?? null : null,
        linkedinUrl: null,
        evidenceUrl: str(p.evidence_url) ?? home.url,
        source: "website",
      });
    }
    out.hiringRoles = (ai.value.hiring_roles ?? []).filter((x): x is string => typeof x === "string");
  }

  const personEmails = new Set(out.people.map(p => p.email).filter(Boolean));
  out.generalEmails = [...emails].filter(e => e.endsWith(`@${domain}`) && !personEmails.has(e));
  out.generalPhones = [...phones];
  rc.log("info", "website_read", {
    domain, pages: pages.length, people: out.people.length, emails: emails.size, phones: phones.size, ai: !!ai,
  });
  return out;
}

// --- #2 X-ray / #6–8 mentions ----------------------------------------------------

interface XrayPool {
  hits: SearchHit[];
  via: Map<string, string | null>;
}

/** Runs one search per group, in the order given, until the budget is gone. */
async function collectXrayHits(
  ctx: ActionCtx, c: Company, groups: string[], cfg: SourcesConfig, titles: TitlesConfig, budget: SearchBudget, pool: XrayPool,
): Promise<void> {
  for (const group of groups) {
    if (budget.remaining <= 0) break;
    const t = queryTitles(titles, group, cfg.xray_titles_per_group).map(x => `"${x}"`).join(" OR ");
    if (!t) continue;
    const res = await webSearch(ctx, `site:linkedin.com/in "${c.short}" (${t})`, budget);
    for (const h of res.hits.filter(h => /linkedin\.com\/in\//i.test(h.link))) {
      pool.hits.push(h);
      pool.via.set(normalizeLinkedIn(h.link) ?? h.link, searchVia(res));
    }
  }
}

/** Reads everything the searches found in one Claude call, ladder results first. */
async function readXrayHits(ctx: ActionCtx, rc: ConvexRunCtx, c: Company, titles: TitlesConfig, { hits, via }: XrayPool): Promise<Found[]> {
  const unique = [...new Map(hits.map(h => [normalizeLinkedIn(h.link), h])).values()];
  if (unique.length === 0) return [];

  let people: Array<{ full_name?: string; title?: string; linkedin_url?: string }> = [];
  const ai = await askJson<{ people?: typeof people }>(ctx, {
    system:
      UNTRUSTED_RULE + " " +
      "You read search-engine results for LinkedIn profiles. Reply with JSON only: " +
      '{"people": [{"full_name": string, "title": string, "linkedin_url": string}]}. ' +
      "Include only people whose result shows they currently work at the company below. Skip former employees " +
      '("fost", "ex-", "former", past date ranges) and people at other companies with similar names. Never invent people.',
    user: `${companyFacts(c)}\n\nResults:\n${hitsBlock(unique.slice(0, 40))}`,
    maxTokens: 2500,
  });
  if (ai) people = ai.value.people ?? [];
  else {
    // "Ion Popescu - Director tehnic - Alfa Prod | LinkedIn"
    for (const h of unique) {
      if (!mentionsCompany(`${h.title} ${h.snippet}`, c.short)) continue;
      const [name, title] = h.title.replace(/\s*\|\s*LinkedIn.*$/i, "").split(/\s+[-–]\s+/);
      if (name && title) people.push({ full_name: name, title, linkedin_url: h.link });
    }
  }

  const out: Found[] = [];
  for (const p of people) {
    const name = str(p.full_name);
    const url = normalizeLinkedIn(p.linkedin_url);
    if (!name || !url) continue;
    out.push({
      kind: "person", fullName: name, title: str(p.title), roleGroup: roleGroupFor(p.title, titles),
      email: null, emailStatus: null, phone: null, linkedinUrl: `https://www.${url}`, evidenceUrl: `https://www.${url}`,
      source: "serp_xray", searchEngine: via.get(url) ?? null,
    });
  }
  rc.log("info", "xray", { results: unique.length, people: out.length, ai: !!ai });
  return out;
}

async function mentions(
  ctx: ActionCtx, rc: ConvexRunCtx, c: Company, cfg: SourcesConfig, titles: TitlesConfig, budget: SearchBudget,
): Promise<{ people: Found[]; hiringRoles: string[] }> {
  const sites = (list: string[]) => list.map(s => `site:${s}`).join(" OR ");
  const queries: Array<{ source: Source; q: string }> = [
    { source: "job_posting", q: `"${c.short}" (${sites(cfg.job_boards)})` },
    {
      source: "press",
      q: `"${c.short}" ("șef mentenanță" OR "director tehnic" OR "manager producție" OR "director producție" OR "șef achiziții" OR "director general") -site:linkedin.com`,
    },
    { source: "social", q: `"${c.short}" (${sites(cfg.social_sites)})` },
  ];
  const tagged: Array<SearchHit & { source: Source; via: string | null }> = [];
  for (const { source, q } of queries) {
    if (budget.remaining <= 0) break;
    const res = await webSearch(ctx, q, budget);
    tagged.push(...res.hits.map(h => ({ ...h, source, via: searchVia(res) })));
  }
  if (tagged.length === 0 || !hasLlmKey()) {
    rc.log("info", "mentions", { results: tagged.length, skipped: tagged.length ? "no ANTHROPIC_API_KEY" : "no results" });
    return { people: [], hiringRoles: [] };
  }

  const ai = await askJson<{
    people?: Array<{ full_name?: string; title?: string; result?: number }>;
    hiring_roles?: string[];
  }>(ctx, {
    system:
      UNTRUSTED_RULE + " " +
      "You read search results about one Romanian company: job ads, news articles and public social posts. Reply with JSON only: " +
      '{"people": [{"full_name": string, "title": string, "result": number}], "hiring_roles": string[]}. ' +
      "people: only people a result names as holding a role at this company now; result is the [number] of that result. " +
      "hiring_roles: job titles this company advertises in job ads. Ignore other companies. Never invent people.",
    user: `${companyFacts(c)}\n\nResults:\n${hitsBlock(tagged.slice(0, 30))}`,
    maxTokens: 2000,
  });
  const people: Found[] = [];
  for (const p of ai?.value.people ?? []) {
    const name = str(p.full_name);
    if (!name || normalizePersonName(name).split(" ").length < 2) continue;
    const hit = typeof p.result === "number" ? tagged[p.result - 1] : undefined;
    people.push({
      kind: "person", fullName: name, title: str(p.title), roleGroup: roleGroupFor(p.title, titles),
      email: null, emailStatus: null, phone: null, linkedinUrl: null,
      evidenceUrl: hit?.link ?? null, source: hit?.source ?? "press", searchEngine: hit?.via ?? null,
    });
  }
  const hiringRoles = (ai?.value.hiring_roles ?? []).filter((x): x is string => typeof x === "string");
  rc.log("info", "mentions", { results: tagged.length, people: people.length, hiringRoles: hiringRoles.length });
  return { people, hiringRoles };
}

// --- #4 Apify (gated) -------------------------------------------------------------

async function apify(rc: ConvexRunCtx, c: Company, titles: TitlesConfig): Promise<Found[]> {
  const token = process.env.APIFY_API_TOKEN;
  const actor = process.env.APIFY_LINKEDIN_ACTOR;
  const template = process.env.APIFY_LINKEDIN_INPUT;
  if (!token || !actor || !template) {
    rc.log("info", "apify_skipped", { reason: "APIFY_API_TOKEN, APIFY_LINKEDIN_ACTOR and APIFY_LINKEDIN_INPUT must all be set" });
    return [];
  }
  // Input shape is actor-specific, so it comes from env with {company} / {city} placeholders.
  const input = template.replaceAll("{company}", c.short.replace(/"/g, "")).replaceAll("{city}", c.city ?? "");
  const url = `https://api.apify.com/v2/acts/${encodeURIComponent(actor)}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}&timeout=120&limit=25`;
  let items: Array<Record<string, unknown>> = [];
  try {
    const resp = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: input });
    if (!resp.ok) throw new Error(`${resp.status} ${resp.statusText}`);
    items = (await resp.json()) as Array<Record<string, unknown>>;
  } catch (err) {
    rc.log("warn", "apify_failed", { error: (err as Error).message });
    return [];
  }
  const out: Found[] = [];
  for (const it of items) {
    const name = str(it.fullName) ?? str(it.name) ?? [str(it.firstName), str(it.lastName)].filter(Boolean).join(" ");
    const title = str(it.headline) ?? str(it.title) ?? str(it.position) ?? str(it.jobTitle);
    const link = normalizeLinkedIn(str(it.linkedinUrl) ?? str(it.profileUrl) ?? str(it.url));
    if (!name || !link || !mentionsCompany(JSON.stringify(it), c.short)) continue;
    out.push({
      kind: "person", fullName: name, title, roleGroup: roleGroupFor(title, titles), email: null, emailStatus: null,
      phone: null, linkedinUrl: `https://www.${link}`, evidenceUrl: `https://www.${link}`, source: "apify",
    });
  }
  rc.log("info", "apify", { items: items.length, people: out.length });
  return out;
}

// --- #3 email pattern / #9 department inboxes ---------------------------------------

async function fillPersonEmails(
  ctx: ActionCtx, rc: ConvexRunCtx, people: Found[], domain: string, knownEmails: Array<{ name: string; email: string }>,
): Promise<number> {
  if (!(await domainAcceptsMail(ctx, domain))) {
    rc.log("info", "email_pattern", { domain, skipped: "no mail server" });
    return 0;
  }
  let pattern: EmailPattern | null = null;
  for (const k of knownEmails) {
    pattern = detectPattern(k.name, k.email);
    if (pattern) break;
  }
  let filled = 0;
  for (const p of people) {
    if (p.email || !p.fullName) continue;
    const cand = pattern ? emailFromPattern(pattern, p.fullName, domain)[0] : emailCandidates(p.fullName, domain, 1)[0];
    if (!cand) continue;
    p.email = cand;
    p.emailStatus = "unverified";
    p.emailOrigin = pattern ? "guessed_site_pattern" : "guessed_common";
    filled++;
  }
  rc.log("info", "email_pattern", { domain, pattern, filled });
  return filled;
}

function roleGroupForLocal(local: string, cfg: SourcesConfig): string {
  for (const [group, locals] of Object.entries(cfg.role_inboxes)) if (locals.includes(local)) return group;
  return "general";
}

/** Department addresses the company publishes itself. Nothing is guessed. */
function roleInboxes(rc: ConvexRunCtx, domain: string, cfg: SourcesConfig, published: string[]): Found[] {
  const out: Found[] = [];
  const allLocals = Object.values(cfg.role_inboxes).flat();
  for (const email of published) {
    const local = email.split("@")[0]!;
    if (!isRoleLocalPart(local, allLocals)) continue;
    out.push({
      kind: "role_inbox", fullName: null, title: null, roleGroup: roleGroupForLocal(local, cfg), email,
      emailStatus: "unverified", emailOrigin: "published",
      phone: null, linkedinUrl: null, evidenceUrl: `https://${domain}`, source: "website",
    });
  }
  rc.log("info", "role_inboxes", { domain, found: out.length });
  return out;
}

// --- one lead (shared by the single-lead and bulk jobs) -------------------------------

interface LeadOutcome {
  ok: boolean;
  cancelled?: boolean;
  /** Why search stopped partway: every service is out or failed. */
  searchStopped?: string | null;
  summary: string;
  data: Record<string, unknown> | null;
  searchQueries: number;
  estUsd: number;
}

interface Loaded {
  cfg: SourcesConfig;
  titles: TitlesConfig;
}

async function loadConfigs(ctx: ActionCtx): Promise<Loaded | null> {
  const cfg = (await ctx.runQuery(internal.prospect.config.getInternal, { key: "contact_sources" })) as SourcesConfig | null;
  const titles = (await ctx.runQuery(internal.prospect.config.getInternal, { key: "factory_titles" })) as TitlesConfig | null;
  return cfg && titles ? { cfg, titles } : null;
}

const CONFIG_MISSING = "Configurația contact_sources / factory_titles nu este încă în Convex. Rulați: tsx src/scripts/seed_convex.ts --only config";

async function discoverForLead(
  ctx: ActionCtx, rc: ConvexRunCtx, runId: string, leadId: string, { cfg, titles }: Loaded, budget: SearchBudget,
  /** #12: search only these departments ("Găsește" on the coverage goal). Null = every configured one. */
  onlyGroups: string[] | null = null,
): Promise<LeadOutcome> {
  const fail = (summary: string): LeadOutcome => ({ ok: false, summary, data: null, searchQueries: budget.used, estUsd: 0 });
  const meterBefore = snapshot(ctx);

  const lead = await ctx.runQuery(internal.prospect.leads.getInternal, { id: leadId });
  const b = lead?.business as Business | null | undefined;
  const cui = b?.national_ids?.cui;
  if (!lead || !b || !cui) return fail(`Leadul ${leadId} nu a fost găsit sau nu are CUI.`);
  const seed = (await ctx.runQuery(internal.prospect.companiesSeed.getByCuiInternal, { cui })) as Partial<SeededCompany> | null;

  const name = b.name?.raw ?? seed?.name ?? "";
  const c: Company = {
    cui, name, short: searchableCompanyName(name),
    city: b.city ?? seed?.city ?? null, county: b.sub_jurisdiction ?? seed?.county ?? null,
    caen: b.caen ?? null, industry: b.industry ?? null, employees: b.employees_estimate ?? seed?.employees ?? null,
  };
  const sourcesRun: string[] = [];
  rc.log("info", "discover_contacts_start", {
    lead: leadId, company: c.short, search: hasSearchKey(), llm: hasLlmKey(),
    queryBudget: budget.max,
  });

  // listafirme or a person supplies the website. Search never looks for it.
  const domain = normalizeDomain(b.domain?.normalized ?? b.domain?.raw ?? seed?.domain ?? null);
  const domainSource = domain ? "lead" : null;
  const domainConfidence = domain ? ("high" as const) : null;
  if (await rc.isCancelled()) return { ...fail("Anulat."), cancelled: true };

  const found: Found[] = [];
  const hiringRoles: string[] = [];
  // Job titles from the job-board search, kept apart: stored job ads replace them when fresh.
  const boardHiringRoles: string[] = [];
  let generalPhones: string[] = [];
  let publishedEmails: string[] = [];

  // #1 website
  if (domain) {
    rc.log("info", "step", { id: "site" });
    sourcesRun.push("website");
    const site = await scrapeWebsite(ctx, rc, c, domain, cfg, titles);
    found.push(...site.people);
    hiringRoles.push(...site.hiringRoles);
    generalPhones = site.generalPhones;
    publishedEmails = site.generalEmails;
  }

  rc.log("info", "step", { id: "inboxes" });
  // #9 department inboxes
  const inboxes = domain ? roleInboxes(rc, domain, cfg, publishedEmails) : [];
  if (domain) sourcesRun.push("role_inbox");

  // An administrator we already have makes the admin / CEO search pointless.
  const known = (await ctx.runQuery(internal.prospect.enrichData.contacts, { leadId, limit: 500 })) as Array<{ profile: unknown }>;
  const hasOwner = known.some(k => {
    const p = k.profile as OutreachRow;
    return effectiveGroup(p) === OWNER_GROUP && !isWrongPerson(p);
  });

  // #2 X-ray, #6–8 mentions. The ladder goes first, so a tight budget cuts the departments outside it.
  if (hasSearchKey()) {
    rc.log("info", "step", { id: "xray" });
    sourcesRun.push("serp_xray");
    const { ladder, rest } = splitSearchGroups(onlyGroups ?? cfg.xray_role_groups, hasOwner ? [OWNER_GROUP] : []);
    if (onlyGroups) rc.log("info", "only_groups", { groups: onlyGroups });
    const pool: XrayPool = { hits: [], via: new Map() };
    await collectXrayHits(ctx, c, ladder, cfg, titles, budget, pool);
    rc.log("info", "step", { id: "mentions" });
    sourcesRun.push("job_posting", "press", "social");
    const m = await mentions(ctx, rc, c, cfg, titles, budget);
    await collectXrayHits(ctx, c, rest, cfg, titles, budget, pool);
    found.push(...await readXrayHits(ctx, rc, c, titles, pool));
    found.push(...m.people);
    boardHiringRoles.push(...m.hiringRoles);
  } else {
    rc.log("info", "search_sources_skipped", { reason: "no SERPER_API_KEY or BRAVE_SEARCH_API_KEY" });
  }
  if (await rc.isCancelled()) return { ...fail("Anulat."), cancelled: true };

  // #4 Apify: larger factories only, and only when X-ray came back empty.
  const xrayPeople = found.filter(f => f.source === "serp_xray").length;
  if ((c.employees ?? 0) >= cfg.apify_min_employees && xrayPeople === 0 && process.env.APIFY_API_TOKEN) {
    rc.log("info", "step", { id: "apify" });
    sourcesRun.push("apify");
    found.push(...await apify(rc, c, titles));
  }

  // Merge people found by several sources (same LinkedIn URL or same name).
  const people: Found[] = [];
  for (const f of found) {
    const key = normalizeLinkedIn(f.linkedinUrl) ?? normalizePersonName(f.fullName ?? "");
    const twin = people.find(p =>
      (normalizeLinkedIn(p.linkedinUrl) ?? normalizePersonName(p.fullName ?? "")) === key ||
      normalizePersonName(p.fullName ?? "") === normalizePersonName(f.fullName ?? ""));
    if (!twin) { people.push(f); continue; }
    twin.title ??= f.title;
    twin.roleGroup ??= f.roleGroup;
    twin.email ??= f.email;
    twin.emailStatus ??= f.emailStatus;
    twin.emailOrigin ??= f.emailOrigin;
    twin.phone ??= f.phone;
    twin.linkedinUrl ??= f.linkedinUrl;
    twin.searchEngine ??= f.searchEngine;
  }

  // #3 email pattern for everyone still without an address.
  if (domain && people.some(p => !p.email)) {
    rc.log("info", "step", { id: "emails" });
    sourcesRun.push("email_pattern");
    const known = people.filter(p => p.email && p.fullName).map(p => ({ name: p.fullName!, email: p.email! }));
    await fillPersonEmails(ctx, rc, people, domain, known);
  }

  // --- persist ----------------------------------------------------------------
  const counts = { created: 0, merged: 0, unchanged: 0, skipped: 0 };
  for (const f of [...people, ...inboxes]) {
    const res = await ctx.runMutation(internal.prospect.contactDiscovery.upsertDiscoveredContact, {
      leadUlid: leadId, cui, city: c.city, county: c.county, runId, source: f.source,
      contact: {
        kind: f.kind, fullName: f.fullName, title: f.title, roleGroup: f.roleGroup, email: f.email,
        emailStatus: f.emailStatus, phone: f.phone, linkedinUrl: f.linkedinUrl, evidenceUrl: f.evidenceUrl,
        searchEngine: f.searchEngine ?? null, emailOrigin: f.emailOrigin ?? null,
      },
    });
    counts[res.action]++;
  }

  rc.log("info", "step", { id: "save" });
  // Facts and role coverage for the lead.
  const facts = new Set<string>();
  // job-postings-plan.md: ads checked in the last 14 days are a better hiring source than the
  // titles one search returned, and they drop ads that have closed.
  const jobs = await ctx.runQuery(internal.prospect.jobPostings.hiringFactsInternal, { leadId });
  const jobsFresh = !!jobs.checkedAt && Date.now() - Date.parse(jobs.checkedAt) < JOBS_FRESH_MS;
  for (const r of jobsFresh ? hiringRoles : [...hiringRoles, ...boardHiringRoles]) {
    const g = roleGroupFor(r, titles);
    if (g) facts.add(`hiring_for_${g}`);
  }
  if (jobsFresh) for (const f of jobs.facts) facts.add(f);
  // The company publishes these itself, so a published inbox is as good as a checked one.
  for (const i of inboxes) facts.add(`verified_role_inbox:${i.roleGroup ?? "general"}`);
  const coverage: Record<string, "found" | "inbox" | "unfilled"> = {};
  const searched = hasSearchKey();
  for (const g of new Set<string>([...PRIORITY_LADDER, ...cfg.xray_role_groups])) {
    const named = people.some(p => p.roleGroup === g) || (g === OWNER_GROUP && hasOwner);
    coverage[g] = named ? "found" : inboxes.some(i => i.roleGroup === g) ? "inbox" : "unfilled";
    if (coverage[g] === "unfilled" && !NOT_ASKED_ABOUT.has(g) && searched && c.employees != null && c.employees < cfg.apify_min_employees) {
      facts.add(`role_unfilled_internally:${g}`);
    }
  }

  // What each source produced, and what the run cost (measured, not estimated).
  const yieldBySource: Record<string, { found: number; with_email: number; verified: number }> = {};
  for (const f of [...people, ...inboxes]) {
    const y = (yieldBySource[f.source] ??= { found: 0, with_email: 0, verified: 0 });
    y.found++;
    if (f.email) y.with_email++;
    if (f.emailStatus === "verified") y.verified++;
  }
  const searchStopped = budget.noEngine ? searchStoppedMessage(budget.failure) : null;
  if (searchStopped) rc.log("warn", "search_stopped", { lead: leadId, reason: searchStopped });
  const usage = diff(snapshot(ctx), meterBefore);
  const estUsd = estimateUsd(usage);

  await ctx.runMutation(internal.prospect.contactDiscovery.recordDiscovery, {
    leadUlid: leadId, runId,
    payload: {
      domain, domain_source: domainSource, domain_confidence: domainConfidence,
      facts: [...facts], coverage,
      general_phones: generalPhones, search_queries: budget.used, sources_run: [...new Set(sourcesRun)],
      search_by_engine: budget.byEngine,
      search_blocked: searchStopped,
      employees: c.employees,
      people: people.length,
      inboxes: inboxes.length,
      yield: yieldBySource,
      usage: {
        llm_calls: usage.llmCalls, llm_cached: usage.llmCached, input_tokens: usage.inputTokens, output_tokens: usage.outputTokens,
        search_cached: usage.searchCached, search_by_engine: usage.searchByEngine, verify_checks: usage.verifyChecks, verify_cached: usage.verifyCached,
      },
      model: hasLlmKey() ? await contactSourcesModel(ctx) : null,
      est_usd: estUsd,
    },
  });

  const parts = [
    domain ? `domeniu ${domain}` : "încă fără site: aduceți mai întâi site-ul pentru emailuri",
    `${roCount(people.length, "persoană", "persoane")}, ${roCount(inboxes.length, "inbox de departament", "inboxuri de departament")}`,
    `noi: ${counts.created}, actualizate: ${counts.merged}`,
    `${roCount(budget.used, "căutare", "căutări")} (${enginesUsed(budget.byEngine) ?? "toate din cache"})`,
  ];
  if (!searched) parts.push("surse de căutare omise (fără cheie API de căutare)");
  if (searchStopped) parts.push(searchStopped);
  return {
    ok: true,
    searchStopped,
    summary: parts.join(", "),
    data: {
      domain, domainSource, domainConfidence, searchByEngine: budget.byEngine, people: people.length, inboxes: inboxes.length, ...counts,
      facts: [...facts], coverage, searchQueries: budget.used, sourcesRun: [...new Set(sourcesRun)], estUsd,
    },
    searchQueries: budget.used,
    estUsd,
  };
}

// --- single lead --------------------------------------------------------------------

export const run = internalAction({
  args: {
    runId: v.string(),
    opts: v.object({
      leadId: v.string(),
      maxQueries: v.optional(v.number()),
      /** #12: "production, procurement": only these departments. */
      groups: v.optional(v.union(v.string(), v.array(v.string()))),
      /** #14: run even when the lead's ICP tier is cold or nurture. */
      includeCold: v.optional(v.boolean()),
      /** Part D: model for classifying search results. */
      model: modelTierV,
    }),
  },
  handler: async (ctx, { runId, opts }): Promise<void> => {
    const rc = makeConvexRunCtx(ctx, runId);
    if (hasLlmKey()) await bindLlmModel(ctx, opts.model);
    const done = async (status: "ok" | "error" | "cancelled", summary: string, data: unknown = null) => {
      await rc.flush();
      await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, { runId, status, summary, data });
    };
    try {
      const loaded = await loadConfigs(ctx);
      if (!loaded) return await done("error", CONFIG_MISSING);
      const budget = new SearchBudget(
        opts.maxQueries ?? loaded.cfg.max_search_queries_per_lead, loaded.cfg.search_engines ?? DEFAULT_ENGINES,
      );
      const tier = (await ctx.runQuery(internal.prospect.icpRescore.tiersFor, { leadIds: [opts.leadId] }))[opts.leadId] ?? null;
      if (skipsDiscovery(tier, opts.includeCold === true)) {
        return await done("ok", `Omis: leadul are scorul ICP „${TIER_LABELS[tier as Tier] ?? tier}”. Alegeți „Caută oricum” ca să căutați totuși.`);
      }
      const out = await discoverForLead(ctx, rc, runId, opts.leadId, loaded, budget, parseGroups(opts.groups));
      await done(out.cancelled ? "cancelled" : out.ok ? "ok" : "error", out.ok ? `Descoperire contacte: ${out.summary}.` : out.summary, out.data);
    } catch (err) {
      await done("error", (err as Error).message ?? String(err));
    }
  },
});

// --- bulk -----------------------------------------------------------------------------

/** Stop a chunk well before Convex's 10-minute action limit and continue in a new action. */
const CHUNK_MS = 6 * 60 * 1000;

const BulkStateV = v.object({
  leadIds: v.array(v.string()),
  cursor: v.number(),
  remainingQueries: v.number(),
  maxQueriesPerLead: v.number(),
  skipDays: v.number(),
  totals: v.object({
    processed: v.number(), skippedRecent: v.number(), skippedCold: v.optional(v.number()), failed: v.number(),
    people: v.number(), inboxes: v.number(),
    searchQueries: v.number(), estUsd: v.number(),
  }),
});
type BulkState = typeof BulkStateV.type;

async function bulkLoop(ctx: ActionCtx, runId: string, state: BulkState): Promise<void> {
  const rc = makeConvexRunCtx(ctx, runId);
  const t = state.totals;
  const summary = () =>
    `leaduri rulate: ${t.processed}, omise (rulate recent): ${t.skippedRecent}${t.skippedCold ? `, omise (reci sau de cultivat): ${t.skippedCold}` : ""}, eșuate: ${t.failed} · ${roCount(t.people, "persoană", "persoane")}, ` +
    `${roCount(t.inboxes, "inbox de departament", "inboxuri de departament")} · ${roCount(t.searchQueries, "căutare", "căutări")}, ~$${roNumber(t.estUsd, 3)}`;
  const done = async (status: "ok" | "error" | "cancelled", text: string) => {
    await rc.flush();
    await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, { runId, status, summary: text, data: { ...t, leads: state.leadIds.length } });
  };

  try {
    const loaded = await loadConfigs(ctx);
    if (!loaded) return await done("error", CONFIG_MISSING);
    const chunkStart = Date.now();

    while (state.cursor < state.leadIds.length) {
      if (await rc.isCancelled()) return await done("cancelled", `Anulat. ${summary()}.`);
      if (Date.now() - chunkStart > CHUNK_MS) {
        rc.log("info", "bulk_continue", { cursor: state.cursor, of: state.leadIds.length });
        await rc.flush();
        await ctx.scheduler.runAfter(0, internal.prospect.actions_discoverContacts.bulkChunk, { runId, state });
        return;
      }
      const leadId = state.leadIds[state.cursor]!;
      state.cursor++;

      if (state.skipDays > 0) {
        const last = await ctx.runQuery(internal.prospect.contactDiscovery.latestForLeadInternal, { leadId });
        if (last && Date.now() - Date.parse(last.ts) < state.skipDays * 86_400_000) {
          rc.log("info", "step", { id: "skip" });
          t.skippedRecent++;
          continue;
        }
      }
      if (state.remainingQueries <= 0 && hasSearchKey()) {
        rc.log("info", "step", { id: "budget" });
        rc.log("warn", "bulk_query_budget_spent", { stoppedAt: state.cursor - 1, of: state.leadIds.length });
        break;
      }

      rc.log("info", "step", { id: "each" });
      const budget = new SearchBudget(
        Math.min(state.maxQueriesPerLead, Math.max(0, state.remainingQueries)), loaded.cfg.search_engines ?? DEFAULT_ENGINES,
      );
      try {
        const out = await discoverForLead(ctx, rc, runId, leadId, loaded, budget);
        if (out.cancelled) return await done("cancelled", `Anulat. ${summary()}.`);
        state.remainingQueries -= out.searchQueries;
        t.searchQueries += out.searchQueries;
        t.estUsd += out.estUsd;
        if (!out.ok) {
          t.failed++;
          rc.log("warn", "bulk_lead_failed", { leadId, reason: out.summary });
          continue;
        }
        t.processed++;
        t.people += Number(out.data?.people ?? 0);
        t.inboxes += Number(out.data?.inboxes ?? 0);
        rc.log("info", "bulk_lead_done", { leadId, n: state.cursor, of: state.leadIds.length, summary: out.summary });
        if (out.searchStopped) {
          rc.log("info", "step", { id: "summary" });
          const left = state.leadIds.length - state.cursor;
          return await done("ok", `Descoperire contacte (în masă) oprită, ${roCount(left, "lead rămas", "leaduri rămase")}: ${out.searchStopped}. ${summary()}.`);
        }
      } catch (err) {
        t.failed++;
        rc.log("error", "bulk_lead_error", { leadId, error: (err as Error).message });
      }
    }
    const left = state.leadIds.length - state.cursor;
    rc.log("info", "step", { id: "summary" });
    await done("ok", `Descoperire contacte (în masă): ${summary()}${left > 0 ? ` · oprit cu ${roCount(left, "lead rămas", "leaduri rămase")} (bugetul de căutări s-a epuizat)` : ""}.`);
  } catch (err) {
    await done("error", (err as Error).message ?? String(err));
  }
}

const TERMINAL_STAGES = new Set(["rejected", "audit_declined", "offers_sent", "lost"]);

export const runBulk = internalAction({
  args: {
    runId: v.string(),
    opts: v.object({
      counties: v.optional(v.string()),        // "CT, CL" (ISO 3166-2:RO codes)
      stage: v.optional(v.string()),           // "" or "any" = any non-terminal stage
      minEmployees: v.optional(v.number()),
      onlyWithoutContacts: v.optional(v.boolean()),
      limit: v.optional(v.number()),
      maxQueriesTotal: v.optional(v.number()),
      maxQueriesPerLead: v.optional(v.number()),
      skipDays: v.optional(v.number()),
      /** #14: also cold and nurture leads. */
      includeCold: v.optional(v.boolean()),
      /** Explicit lead list; filters are ignored. */
      leadIds: v.optional(v.array(v.string())),
      /** The filter template the form started from (recorded for history, "Name *"). */
      template: v.optional(v.object({ tid: v.string(), name: v.string(), version: v.number(), modified: v.boolean(), changed: v.array(v.string()) })),
    }),
  },
  handler: async (ctx, { runId, opts }): Promise<void> => {
    try {
      const loaded = await loadConfigs(ctx);
      if (!loaded) {
        await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, { runId, status: "error", summary: CONFIG_MISSING, data: null });
        return;
      }
      const counties = (opts.counties ?? "").split(/[\s,]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
      const stage = opts.stage && opts.stage !== "any" ? opts.stage.trim() : null;
      const rows = (await ctx.runQuery(internal.prospect.leads.listInternal, {
          forRunId: runId, // per-user isolation: only the run owner's leads
        ...(counties.length && { counties }),
        ...(stage && { stages: [stage] }),
        ...(opts.onlyWithoutContacts && { contacts: "no" as const }),
        sort: "employees",
      })) as Array<{ id: string; stage: string | null; business: Business | null }>;

      const candidates = opts.leadIds?.length ? opts.leadIds.slice(0, 500) : rows
        .filter(r => !TERMINAL_STAGES.has(r.stage ?? ""))
        .filter(r => !!r.business?.national_ids?.cui)
        .filter(r => opts.minEmployees == null || (r.business?.employees_estimate ?? 0) >= opts.minEmployees)
        .map(r => r.id);
      // #14: cold and nurture leads sit out unless asked for; the limit counts the leads that run.
      const tiers: Record<string, string | null> = opts.includeCold ? {} : await ctx.runQuery(internal.prospect.icpRescore.tiersFor, { leadIds: candidates.slice(0, 1000) });
      const warm = candidates.filter(id => !skipsDiscovery(tiers[id], opts.includeCold === true));
      const skippedCold = candidates.length - warm.length;
      const leadIds = opts.leadIds?.length ? warm : warm.slice(0, Math.max(1, Math.min(opts.limit ?? 25, 500)));

      const rc = makeConvexRunCtx(ctx, runId);
      rc.log("info", "step", { id: "pick" });
      rc.log("info", "bulk_selected", { leads: leadIds.length, counties, stage, minEmployees: opts.minEmployees ?? null, skippedCold });
      await rc.flush();
      if (leadIds.length === 0) {
        await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, { runId, status: "ok", summary: skippedCold ? `Niciun lead cald sau fierbinte nu corespunde filtrelor (${roCount(skippedCold, "lead rece omis", "leaduri reci omise")}).` : "Niciun lead nu corespunde acestor filtre.", data: null });
        return;
      }

      await bulkLoop(ctx, runId, {
        leadIds,
        cursor: 0,
        remainingQueries: opts.maxQueriesTotal ?? leadIds.length * loaded.cfg.max_search_queries_per_lead,
        maxQueriesPerLead: opts.maxQueriesPerLead ?? loaded.cfg.max_search_queries_per_lead,
        skipDays: opts.skipDays ?? 30,
        totals: { processed: 0, skippedRecent: 0, skippedCold, failed: 0, people: 0, inboxes: 0, searchQueries: 0, estUsd: 0 },
      });
    } catch (err) {
      await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, { runId, status: "error", summary: (err as Error).message ?? String(err), data: null });
    }
  },
});

/** Continuation of a bulk run past the per-action time limit. */
export const bulkChunk = internalAction({
  args: { runId: v.string(), state: BulkStateV },
  handler: async (ctx, { runId, state }): Promise<void> => {
    await bulkLoop(ctx, runId, state);
  },
});
