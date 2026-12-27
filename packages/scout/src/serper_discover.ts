/**
 * The supplier finder (discover.ts) on Google results from Serper
 * (google.serper.dev), with two cheap Claude Haiku calls around it:
 *
 *   1. queries: the product, brand and filters become a few short Google
 *      queries in the country's language, with the trade words a local buyer
 *      would use;
 *   2. Serper: each query from that country (gl) in its language (hl);
 *      marketplaces, directories and excluded sites are dropped, results are
 *      grouped by site;
 *   3. pick: Haiku reads the results (fenced, untrusted) and lists the
 *      companies that sell the product, through the same report shape as
 *      before. A website or proof page that is not among the results is
 *      dropped, so nothing invented gets through.
 *
 * Every suggestion is still checked on the supplier's own site afterwards
 * (discover.ts), so nothing here is trusted as is.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { fenceUntrusted, sanitizeUntrusted, UNTRUSTED_RULE } from "../../core/src/untrusted.ts";
import type { AiUsage } from "./ai.ts";
import type { Country } from "./countries.ts";
import { SUPPLIER_TYPES, type Filters, type FinderResult, type ProductQuery, type Suggestion, type SupplierFinder } from "./discover.ts";
import { hostIn, hostOf, MARKETPLACES } from "./supplier_page.ts";

/** Both Claude steps: short, structured, cheap. */
export const FINDER_MODEL = "claude-haiku-5-5";
const SERPER_URL = "https://google.serper.dev/search";
/** Results asked per query. */
const PER_QUERY = 20;
/** Pages kept per site for the pick step: enough to see what it sells. */
const PER_HOST = 3;
/** Sites sent to the pick step, at most. */
const HOSTS_MAX = 60;

/** Google's interface language (hl) per country. */
const HL: Record<string, string> = {
  ro: "ro", hu: "hu", bg: "bg", de: "de", at: "de", it: "it", pl: "pl", cz: "cs", sk: "sk", si: "sl", hr: "hr", gr: "el", fr: "fr",
  es: "es", pt: "pt", nl: "nl", be: "nl", lu: "fr", dk: "da", se: "sv", fi: "fi", ee: "et", lv: "lv", lt: "lt", ie: "en", cy: "el", mt: "en",
};
export const hlOf = (code: string): string => HL[code] ?? "en";

const QueriesSchema = z.object({ queries: z.array(z.string().min(2).max(120)).min(1).max(10) });

const SuggestionSchema = z.object({
  name: z.string().min(1).max(200),
  website: z.string().min(3).max(300),
  type: z.enum(SUPPLIER_TYPES),
  city: z.string().max(100).nullable(),
  proofUrl: z.string().max(1000).nullable(),
  brands: z.array(z.string().max(80)).max(20),
  why: z.string().max(400),
});
const ReportSchema = z.object({ suppliers: z.array(SuggestionSchema).max(40) });

const QUERY_SYSTEM = `You write Google search queries that find companies selling a product, for a Romanian company that buys from suppliers (procurement).
- Write the queries in the country's language, with the words a local buyer would use: translate the product name into its usual trade terms, and use the model or part number as is.
- Several short queries (2–6 words) beat one long one. Mix: the product name; the product with "distributor" / "wholesale" / "supplier" in the local language; the brand with "dealer" when a brand is given; the product with "price" when prices are wanted.
- No operators, quotes or site: filters.
${UNTRUSTED_RULE}`;

const PICK_SYSTEM = `You read Google search results and list the real companies that sell a given product, for a Romanian company that buys from suppliers (procurement).
- Only companies whose own site appears in the results. website must be that site (its domain, as in the results). Never give marketplaces, price-comparison sites, business directories, news, forums or social networks.
- proofUrl must be one of the result URLs, on the company's own site, that shows the product or its category; null when none does.
- Prefer manufacturers and distributors that sell to companies, then shops. Fewer real suppliers beat a long list; skip a site when the results don't show that it sells the product.
- Do not invent companies, websites or details. Write "why" in Romanian, short.
${UNTRUSTED_RULE}`;

const TYPE_TEXT: Record<string, string> = { producator: "manufacturers", distribuitor: "distributors / wholesalers", magazin: "shops", altul: "other suppliers" };

/** What both Claude steps know about the product, the country and what the user prefers. */
export function productBrief(product: ProductQuery, country: Country, f: Filters): string {
  const lines = [
    `Product: ${sanitizeUntrusted(product.query, 300)}`,
    product.brand ? `Brand: ${sanitizeUntrusted(product.brand, 80)}` : null,
    product.specs ? `Specifications: ${sanitizeUntrusted(product.specs, 600)}` : null,
    `Country: ${country.name} (${country.code.toUpperCase()}), language: ${country.language}. Only companies based in this country.`,
  ];
  const wants: string[] = [];
  if (f.types?.length) wants.push(`only ${f.types.map((t) => TYPE_TEXT[t]).join(" or ")}`);
  if (f.b2b) wants.push("they sell to companies (B2B / wholesale)");
  const brand = f.brand ?? product.brand;
  if (f.authorized && brand) wants.push(`authorised dealers or distributors of ${sanitizeUntrusted(brand, 80)}`);
  else if (brand) wants.push(`they sell the brand ${sanitizeUntrusted(brand, 80)}`);
  if (f.publicPrices) wants.push("prices are shown on their site");
  if (f.inStock) wants.push("the product is in stock");
  if (f.shipsRo && country.code !== "ro") wants.push("they deliver to Romania (or across the EU)");
  if (f.cities?.length) wants.push(`located in or near: ${f.cities.map((c) => sanitizeUntrusted(c, 60)).join(", ")}`);
  if (wants.length) lines.push(`Prefer suppliers where: ${wants.join("; ")}.`);
  return lines.filter(Boolean).join("\n");
}

export type SerperHit = { title: string; link: string; snippet: string };

export type SerperOptions = {
  client?: Anthropic;
  model?: string;
  apiKey?: string;
  fetch?: typeof fetch;
  /** Google queries per country. */
  maxQueries?: number;
  onUsage?: (u: AiUsage) => void;
};

/** One Google query through Serper. Throws with the HTTP status when Serper refuses. */
export async function serperSearch(q: string, country: Country, o: { apiKey: string; fetch?: typeof fetch }): Promise<SerperHit[]> {
  const res = await (o.fetch ?? fetch)(SERPER_URL, {
    method: "POST",
    headers: { "X-API-KEY": o.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ q, gl: country.code, hl: hlOf(country.code), num: PER_QUERY }),
  });
  if (!res.ok) throw new Error(`Serper ${res.status}`);
  const data = (await res.json()) as { organic?: Array<{ title?: unknown; link?: unknown; snippet?: unknown }> };
  return (data.organic ?? [])
    .filter((r) => typeof r.link === "string" && /^https?:\/\//i.test(r.link))
    .map((r) => ({ title: typeof r.title === "string" ? r.title : "", link: r.link as string, snippet: typeof r.snippet === "string" ? r.snippet : "" }));
}

/** Results by site, marketplaces and excluded sites out, a few pages per site, in the order Google ranked them. */
export function groupByHost(hits: SerperHit[], blocked: readonly string[]): Map<string, SerperHit[]> {
  const by = new Map<string, SerperHit[]>();
  const seen = new Set<string>();
  for (const h of hits) {
    const host = hostOf(h.link);
    if (!host || seen.has(h.link) || hostIn(host, blocked)) continue;
    seen.add(h.link);
    if (!by.has(host) && by.size >= HOSTS_MAX) continue;
    const list = by.get(host) ?? [];
    if (list.length < PER_HOST) list.push(h);
    by.set(host, list);
  }
  return by;
}

function resultsText(by: Map<string, SerperHit[]>): string {
  const blocks = [...by].map(([host, hits]) => [`site: ${host}`, ...hits.map((h) => `- ${h.link}\n  ${h.title.slice(0, 200)}\n  ${h.snippet.slice(0, 300)}`)].join("\n"));
  return fenceUntrusted(blocks.join("\n\n"));
}

export function serperSupplierFinder(o: SerperOptions = {}): SupplierFinder {
  const client = o.client ?? new Anthropic();
  const model = o.model ?? FINDER_MODEL;
  const apiKey = o.apiKey ?? process.env.SERPER_API_KEY ?? "";
  const maxQueries = o.maxQueries ?? 6;

  async function writeQueries(brief: string, max: number, notes: string[]): Promise<string[]> {
    try {
      const r = await client.beta.messages.parse({
        model,
        max_tokens: 1000,
        system: QUERY_SYSTEM,
        output_config: { effort: "low", format: betaZodOutputFormat(QueriesSchema) },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        messages: [{ role: "user", content: `${brief}\nWrite up to ${max} queries.` }],
      });
      const ok = r.stop_reason !== "refusal" && !!r.parsed_output;
      o.onUsage?.(usageOf("plan_queries", r.usage, ok));
      if (ok) return [...new Set(r.parsed_output!.queries.map((q) => q.replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, max);
      notes.push("Claude n-a scris căutările; caut după numele piesei");
    } catch (err) {
      o.onUsage?.(usageOf("plan_queries", null, false));
      console.warn("[scout] queries failed", err);
      notes.push("Claude n-a scris căutările; caut după numele piesei");
    }
    return [];
  }

  return {
    async find({ product, country, filters, max }): Promise<FinderResult> {
      if (!apiKey) throw new Error("SERPER_API_KEY lipsește");
      const notes: string[] = [];
      const brief = productBrief(product, country, filters);
      const blocked = [
        ...(filters.allowMarketplaces ? [] : MARKETPLACES),
        ...(filters.exclude ?? []).map((x) => hostOf(x)).filter((x): x is string => !!x),
      ];

      // 1. Queries. Without Claude's, the product name (and brand) still searches.
      let queries = await writeQueries(brief, maxQueries, notes);
      if (!queries.length) queries = [[product.query, product.brand].filter(Boolean).join(" ").slice(0, 120)];

      // 2. Google, from the country, in its language. One query failing doesn't stop the others.
      const hits: SerperHit[] = [];
      let failed = 0;
      let lastError = "";
      const results = await Promise.all(
        queries.map(async (q) => {
          try {
            return await serperSearch(q, country, { apiKey, fetch: o.fetch });
          } catch (err) {
            failed++;
            lastError = err instanceof Error ? err.message : String(err);
            return [];
          }
        }),
      );
      for (const r of results) hits.push(...r);
      o.onUsage?.({ purpose: "google_search", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, searches: queries.length - failed, ok: failed < queries.length });
      if (failed === queries.length) throw new Error(`căutarea Google n-a mers (${lastError})`);
      if (failed) notes.push(`${failed} din ${queries.length} căutări Google n-au mers`);

      const searchUrls = [...new Set(hits.map((h) => h.link))];
      const byHost = groupByHost(hits, blocked);
      if (!byHost.size) {
        notes.push(`Google n-a găsit site-uri de firme (${queries.length} căutări)`);
        return { suggestions: [], searchUrls, notes };
      }

      // 3. Which of these sites are suppliers. Only sites and pages from the results count.
      let picked: Suggestion[] = [];
      try {
        const r = await client.beta.messages.parse({
          model,
          max_tokens: 8000,
          system: PICK_SYSTEM,
          output_config: { effort: "low", format: betaZodOutputFormat(ReportSchema) },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          messages: [{ role: "user", content: `${brief}\nFind up to ${max} suppliers.\n\nGoogle results (${queries.map((q) => `„${sanitizeUntrusted(q, 120)}”`).join(", ")}):\n${resultsText(byHost)}` }],
        });
        const ok = r.stop_reason !== "refusal" && !!r.parsed_output;
        o.onUsage?.(usageOf("pick_suppliers", r.usage, ok));
        if (r.stop_reason === "refusal") notes.push("Claude a refuzat alegerea furnizorilor");
        else if (!r.parsed_output) notes.push("lista primită de la Claude n-a avut forma cerută");
        else picked = r.parsed_output.suppliers.map(clean);
      } catch (err) {
        o.onUsage?.(usageOf("pick_suppliers", null, false));
        throw err;
      }

      const links = new Set(searchUrls);
      const suggestions: Suggestion[] = [];
      const taken = new Set<string>();
      for (const s of picked) {
        const host = hostOf(s.website);
        // The site must be one Google returned (not a blocked one), once.
        const site = host ? [...byHost.keys()].find((h) => h === host || h.endsWith(`.${host}`) || host.endsWith(`.${h}`)) : undefined;
        if (!site || taken.has(site)) continue;
        taken.add(site);
        suggestions.push({ ...s, proofUrl: s.proofUrl && links.has(s.proofUrl) && hostOf(s.proofUrl) === site ? s.proofUrl : null });
        if (suggestions.length >= max) break;
      }
      if (picked.length > suggestions.length) notes.push(`${picked.length - suggestions.length} sugestii fără site în rezultate, lăsate deoparte`);
      return { suggestions, searchUrls, notes };
    },
  };
}

function clean(s: z.infer<typeof SuggestionSchema>): Suggestion {
  return {
    name: s.name.trim(),
    website: s.website.trim(),
    type: s.type,
    city: s.city?.trim() || null,
    proofUrl: s.proofUrl && /^https?:\/\//i.test(s.proofUrl.trim()) ? s.proofUrl.trim() : null,
    brands: [...new Set(s.brands.map((b) => b.trim()).filter(Boolean))],
    why: s.why.trim(),
  };
}

function usageOf(purpose: AiUsage["purpose"], u: Anthropic.Beta.BetaUsage | null | undefined, ok: boolean): AiUsage {
  return {
    purpose,
    inputTokens: (u?.input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0),
    outputTokens: u?.output_tokens ?? 0,
    cacheReadTokens: u?.cache_read_input_tokens ?? 0,
    searches: 0,
    ok,
  };
}
