/**
 * Web search client for the contact-source waterfall (plan.md 3.9, sources
 * #0 domain, #2 LinkedIn X-ray, #6 job posts, #7 press, #8 social).
 *
 * Engine order (config/contact_sources.json → search_engines):
 *   1. serper_free  Serper.dev's one-time 2,500 signup queries.
 *   2. brave        Brave Search API, $5 monthly credit (~1,000 queries); we stop at 950.
 * When one runs out, the same search moves to the next by itself. When both are
 * out the run says so. Nothing here can spend money: paid Serper is gone on purpose.
 * google_cse still works if you list it, but Google closed it to new users and
 * shuts it down on 2027-01-01. Each result is labelled with its engine.
 *
 * Results are cached in `providerCache` (provider "search") for 30 days, so
 * re-running discovery on the same lead makes no new calls.
 *
 * Every non-cached call spends one unit of the caller's SearchBudget, the
 * per-lead query cap.
 */
import type { ActionCtx } from "../_readOnly";
import { api, internal } from "../_generated/api";
import { meterFor } from "./cs_meter";
import { budgetReason, recordSpend } from "./_spendGuard";
import { SERPER_USD_PER_QUERY } from "../../packages/prospect/core/budget";

const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;
const TIMEOUT_MS = 15_000;
const GOOGLE_CSE_SHUTDOWN = Date.parse("2027-01-01T00:00:00Z");

export type Engine = "google_cse" | "brave" | "serper_free";

export interface EngineConfig {
  engine: Engine;
  /** Free queries per period; null = paid, no counter. */
  limit: number | null;
  period: "day" | "month" | "lifetime" | null;
}

/** Used when config/contact_sources.json has no search_engines list. */
export const DEFAULT_ENGINES: EngineConfig[] = [
  { engine: "serper_free", limit: 2500, period: "lifetime" },
  { engine: "brave", limit: 950, period: "month" },
];

export interface SearchHit {
  title: string;
  link: string;
  snippet: string;
}

export interface SearchResult {
  hits: SearchHit[];
  cached: boolean;
  /** Engine that answered (for a cache hit: the engine that answered originally, if known). */
  engine: Engine | "unknown" | "none";
}

export class SearchBudget {
  used = 0;
  /** Live (non-cached) queries per engine. */
  byEngine: Partial<Record<Engine, number>> = {};
  /** Engines that ran out or failed during this run; not retried until the next run. */
  failed = new Set<Engine>();
  /** The last error that wasn't simply running out of queries. */
  failure: string | null = null;
  /** Every engine is out or failed, so this run can't search any more. */
  noEngine = false;
  constructor(
    public readonly max: number,
    public readonly engines: EngineConfig[] = DEFAULT_ENGINES,
  ) {}
  get remaining(): number {
    return Math.max(0, this.max - this.used);
  }
}

export function available(engine: string): boolean {
  switch (engine) {
    case "google_cse": return !!process.env.GOOGLE_CSE_KEY && !!process.env.GOOGLE_CSE_CX && Date.now() < GOOGLE_CSE_SHUTDOWN;
    case "brave": return !!process.env.BRAVE_SEARCH_API_KEY;
    case "serper_free": return !!process.env.SERPER_API_KEY;
    // Anything else, such as "serper_paid" in a config that hasn't been re-seeded, is never used.
    default: return false;
  }
}

export function hasSearchKey(): boolean {
  return (["serper_free", "brave", "google_cse"] as Engine[]).some(available);
}

class QuotaError extends Error {}

async function fetchJson(url: string, init: RequestInit): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const resp = await fetch(url, { ...init, signal: ctrl.signal });
    // 402 payment required / 429 quota or rate / 403 daily-limit (Google): this engine is done for now.
    if (resp.status === 402 || resp.status === 429 || resp.status === 403) {
      throw new QuotaError(`${resp.status} ${resp.statusText}`);
    }
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      // Serper answers "Not enough credits" with a 400.
      if (/credit|quota|limit exceeded/i.test(body)) throw new QuotaError(`${resp.status} ${body.slice(0, 120)}`);
      throw new Error(`${resp.status} ${resp.statusText}`);
    }
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

async function serper(q: string, num: number): Promise<SearchHit[]> {
  const json = (await fetchJson("https://google.serper.dev/search", {
    method: "POST",
    headers: { "X-API-KEY": process.env.SERPER_API_KEY ?? "", "Content-Type": "application/json" },
    body: JSON.stringify({ q, gl: "ro", hl: "ro", num }),
  })) as { organic?: Array<{ title?: string; link?: string; snippet?: string }> };
  return (json.organic ?? [])
    .filter(o => !!o.link)
    .map(o => ({ title: o.title ?? "", link: o.link ?? "", snippet: o.snippet ?? "" }));
}

async function brave(q: string, num: number): Promise<SearchHit[]> {
  // Romania isn't on Brave's country list and the code answers 422, so ask for Romanian pages instead.
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=${Math.min(num, 20)}&country=ALL&search_lang=ro`;
  const json = (await fetchJson(url, {
    headers: { "X-Subscription-Token": process.env.BRAVE_SEARCH_API_KEY ?? "", Accept: "application/json" },
  })) as { web?: { results?: Array<{ title?: string; url?: string; description?: string }> } };
  return (json.web?.results ?? [])
    .filter(r => !!r.url)
    .map(r => ({ title: r.title ?? "", link: r.url ?? "", snippet: (r.description ?? "").replace(/<[^>]+>/g, "") }));
}

async function googleCse(q: string, num: number): Promise<SearchHit[]> {
  const url =
    `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(process.env.GOOGLE_CSE_KEY ?? "")}` +
    `&cx=${encodeURIComponent(process.env.GOOGLE_CSE_CX ?? "")}&q=${encodeURIComponent(q)}&num=${Math.min(num, 10)}&gl=ro&hl=ro`;
  const json = (await fetchJson(url, {})) as { items?: Array<{ title?: string; link?: string; snippet?: string }> };
  return (json.items ?? [])
    .filter(i => !!i.link)
    .map(i => ({ title: i.title ?? "", link: i.link ?? "", snippet: i.snippet ?? "" }));
}

function call(engine: Engine, q: string, num: number): Promise<SearchHit[]> {
  if (engine === "google_cse") return googleCse(q, num);
  if (engine === "brave") return brave(q, num);
  return serper(q, num);
}

/** The providerCache key for a search, so callers can find and delete their rows. */
export function searchCacheKey(q: string, num = 10): string {
  return `${num}:${q}`;
}

/**
 * Run one search. Returns cached hits when fresh; otherwise walks the engine
 * list and uses the first one with free allowance left.
 * Returns no hits (engine "none") when nothing is available or the per-lead
 * budget is spent — callers treat that as "source skipped", not an error.
 */
export async function webSearch(
  ctx: ActionCtx,
  q: string,
  budget: SearchBudget,
  num = 10,
): Promise<SearchResult> {
  const key = searchCacheKey(q, num);
  const row = await ctx.runQuery(internal.prospect.providerCache.getInternal, { provider: "search", key });
  if (row && Date.now() - row.fetchedAt <= CACHE_TTL_MS) {
    meterFor(ctx).searchCached++;
    // Older cache rows hold a bare array; newer ones record the engine too.
    const val = row.value as SearchHit[] | { hits: SearchHit[]; engine: Engine };
    return Array.isArray(val)
      ? { hits: val, cached: true, engine: "unknown" }
      : { hits: val.hits, cached: true, engine: val.engine };
  }
  if (budget.noEngine || budget.remaining <= 0) return { hits: [], cached: false, engine: "none" };

  for (const e of budget.engines) {
    if (!available(e.engine) || budget.failed.has(e.engine)) continue;
    if (e.engine === "serper_free") {
      const over = await budgetReason(ctx, "serper", SERPER_USD_PER_QUERY);
      if (over) { budget.failed.add(e.engine); budget.failure = over; continue; }
    }
    if (e.limit != null && e.period) {
      const slot = await ctx.runMutation(internal.prospect.searchQuota.tryConsume, { engine: e.engine, period: e.period, limit: e.limit });
      if (!slot.ok) continue;
    }
    try {
      const hits = await call(e.engine, q, num);
      budget.used++;
      if (e.engine === "serper_free") await recordSpend(ctx, "serper", SERPER_USD_PER_QUERY);
      budget.byEngine[e.engine] = (budget.byEngine[e.engine] ?? 0) + 1;
      const m = meterFor(ctx);
      m.searchByEngine[e.engine] = (m.searchByEngine[e.engine] ?? 0) + 1;
      await ctx.runMutation(internal.prospect.providerCache.setInternal, { provider: "search", key, value: { hits, engine: e.engine } });
      return { hits, cached: false, engine: e.engine };
    } catch (err) {
      budget.failed.add(e.engine);
      if (!(err instanceof QuotaError)) budget.failure = `${e.engine}: ${(err as Error).message}`;
      if (err instanceof QuotaError && e.limit != null && e.period) {
        // The provider says the allowance is gone even if our counter doesn't: trust the provider.
        await ctx.runMutation(internal.prospect.searchQuota.markExhausted, { engine: e.engine, period: e.period, limit: e.limit });
      }
      // Try the next engine.
    }
  }
  budget.noEngine = true;
  return { hits: [], cached: false, engine: "none" };
}

/** Sites that list companies but are never the company's own website. */
export const DIRECTORY_HOSTS = [
  "listafirme.ro", "termene.ro", "risco.ro", "firme.info", "totalfirme.ro", "romanian-companies.eu",
  "infobusiness.ro", "firmepenet.ro", "confidas.ro", "mfinante.gov.ro", "anaf.ro", "onrc.ro",
  "facebook.com", "instagram.com", "linkedin.com", "youtube.com", "tiktok.com", "x.com", "twitter.com",
  "wikipedia.org", "google.com", "olx.ro", "ejobs.ro", "bestjobs.eu", "hipo.ro", "paginiaurii.ro",
  "cylex.ro", "infocui.ro", "lista-firme.info", "firmeromania.com", "emag.ro", "glami.ro",
];

export function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isDirectoryHost(host: string): boolean {
  return DIRECTORY_HOSTS.some(d => host === d || host.endsWith(`.${d}`));
}
