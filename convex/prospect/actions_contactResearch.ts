"use node";
/**
 * Queued script `contact-research` (one contact, pressed by hand): collects
 * public material about a person, keeps only what's really about them, and has
 * Claude write a summary in which every claim carries a checked quote.
 *
 * Never logs in anywhere. Logs carry hosts and reasons, not names or text, because
 * run logs don't expire the way the evidence does.
 */
import { modelFor, modelTierV } from "./_models";
import { roCount } from "../../packages/prospect/core/ro_format";
import { internalAction } from "../_readOnly";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import { makeConvexRunCtx } from "./_runCtx";
import { askJson, hasLlmKey } from "./cs_llm";
import { meterFor } from "./cs_meter";
import { fetchPage, htmlToText } from "./cs_html";
import { DEFAULT_ENGINES, SearchBudget, hasSearchKey, hostOf, isDirectoryHost, searchCacheKey, webSearch, type EngineConfig, type SearchHit } from "./cs_search";
import { searchableCompanyName } from "./cs_names";
import { fetchTranscript, hasTranscriptKey } from "./cs_transcripts";
import { fetchLinkedInPosts } from "./cs_linkedinPosts";
import { RESEARCH_SOURCES, sectorSites, type ResearchSourceDef, type SearchDepth, type SectorSites } from "../../packages/prospect/core/research_sources";
import {
  IDENTITY_SYSTEM,
  MAX_IDENTITY_DOCS,
  activityExcerpt,
  authorMetaOf,
  buildIdentityPrompt,
  buildResearchQueries,
  classifyIdentity,
  nameIsAuthor,
  nameVariants,
  parseIdentityAnswer,
  routeHit,
  selectHits,
  windowAroundName,
  type CandidateDoc,
  type PersonKey,
  type PickedHit,
} from "../../packages/prospect/core/contact_identity";
import {
  CONTACT_RESEARCH_SYSTEM,
  RESEARCH_BLOCKS,
  buildResearchPrompt,
  verifyResearch,
  type RawResearch,
  type ResearchSource,
} from "../../packages/prospect/core/contact_research";

/** Parallel page reads, so one run stays polite to the sites and inside the action time limit. */
const FETCH_CONCURRENCY = 5;
/** Characters kept per article, around the name. */
const ARTICLE_MAX_CHARS = 6000;
/** htmlToText can return far more than is worth scanning for a name. */
const MAX_PAGE_CHARS = 200_000;
const TRANSCRIPT_CHARS = 20_000;

function newUlid(): string {
  const t = Date.now().toString(36).toUpperCase().padStart(10, "0");
  const r = Array.from({ length: 16 }, () => Math.floor(Math.random() * 32).toString(32).toUpperCase()).join("");
  return (t + r).slice(0, 26);
}

type Profile = {
  first_name?: string | null;
  last_name?: string | null;
  full_name?: { raw?: string } | null;
  title?: string | null;
  city?: string | null;
  linkedin_url?: { raw?: string; normalized?: string } | null;
};

/** A document before the identity check, with the search snippet to fall back on. */
interface Gathered {
  doc: CandidateDoc;
  publishedAt: string | null;
  source: ResearchSourceDef | null;
  authorMeta?: string | null;
}

type Hit = PickedHit<SearchHit & { group: number }>;

const snippetDoc = (h: Hit): Gathered => ({ doc: { kind: "snippet", url: h.link, title: h.title || null, text: h.snippet }, publishedAt: null, source: h.source });

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  }));
  return out;
}

async function readArticle(h: Hit): Promise<Gathered> {
  if (h.source?.read === "snippet") return snippetDoc(h);
  const page = await fetchPage(h.link);
  if (!page) return snippetDoc(h);
  const text = htmlToText(page.html).slice(0, MAX_PAGE_CHARS);
  return { doc: { kind: "article", url: h.link, title: h.title || null, text }, publishedAt: null, source: h.source, authorMeta: authorMetaOf(page.html) };
}

async function readVideo(h: Hit): Promise<Gathered> {
  const transcript = await fetchTranscript(h.link);
  if (!transcript) return snippetDoc(h);
  // Title and description usually carry the guest's name; captions often garble it.
  const text = `${h.snippet}\n${transcript.slice(0, TRANSCRIPT_CHARS)}`;
  return { doc: { kind: "transcript", url: h.link, title: h.title || null, text }, publishedAt: null, source: h.source };
}

export const run = internalAction({
  args: {
    runId: v.string(),
    opts: v.object({ leadId: v.string(), contactId: v.string(), includeLinkedInPosts: v.optional(v.boolean()), searchDepth: v.optional(v.string()), model: modelTierV }),
  },
  handler: async (ctx, { runId, opts }): Promise<void> => {
    const rc = makeConvexRunCtx(ctx, runId);
    const done = async (status: "ok" | "error", summary: string, data: unknown = null) => {
      await rc.flush();
      await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, { runId, status, summary, data });
    };
    try {
      const { leadId, contactId } = opts;

      // --- load ---------------------------------------------------------------
      rc.log("info", "step", { id: "load" });
      const contact = await ctx.runQuery(internal.prospect.contactEvidence.contactInternal, { contactId });
      if (!contact) return await done("error", `Contactul ${contactId} nu a fost găsit.`);
      if (contact.researchBlockedAt) return await done("error", "Cercetarea este blocată pentru acest contact. Nu s-a colectat nimic.");
      if (!contact.linkedLeadIds.includes(leadId)) return await done("error", "Acest contact nu este legat de acel lead.");

      const lead = await ctx.runQuery(internal.prospect.leads.getInternal, { id: leadId });
      const business = lead?.business as {
        name?: { raw?: string };
        city?: string | null;
        industry?: string | null;
        caen?: string | null;
        sub_jurisdiction?: string | null;
        domain?: { normalized?: string } | null;
      } | null | undefined;
      if (!business?.name?.raw) return await done("error", `Leadul ${leadId} nu a fost găsit sau nu are date despre companie.`);

      const p = (contact.profile ?? {}) as Profile;
      const fullName = (p.full_name?.raw ?? [p.first_name, p.last_name].filter(Boolean).join(" ")).trim();
      const variants = nameVariants(fullName);
      if (variants.length === 0) return await done("error", "Acest contact nu are nume complet, așa că nu există ceva sigur de căutat.");
      if (!hasLlmKey()) return await done("error", "Nu există cheie Anthropic pe Convex, așa că nu s-a colectat nimic. Rulați: npx convex env set ANTHROPIC_API_KEY sk-ant-…");
      if (!hasSearchKey()) return await done("error", "Nu există cheie de căutare pe Convex, așa că nu s-a colectat nimic.");

      const linkedinUrl = p.linkedin_url?.normalized ? `https://www.${p.linkedin_url.normalized.replace(/^https?:\/\/(www\.)?/, "")}` : null;
      const company = searchableCompanyName(business.name.raw);
      const person: PersonKey = {
        fullName, company, title: p.title ?? null, city: p.city ?? business.city ?? null, industry: business.industry ?? null, linkedinUrl,
      };

      // --- search -------------------------------------------------------------
      rc.log("info", "step", { id: "search" });
      const cfg = (await ctx.runQuery(internal.prospect.config.getInternal, { key: "contact_sources" })) as { search_engines?: EngineConfig[]; research_sector_sites?: Record<string, SectorSites> } | null;
      const depth: SearchDepth = opts.searchDepth === "18" ? 18 : 10;
      const budget = new SearchBudget(depth, cfg?.search_engines ?? DEFAULT_ENGINES);
      const domain = business.domain?.normalized ?? null;
      const sector = sectorSites(cfg?.research_sector_sites, business.caen);
      const queries = buildResearchQueries({
        ...person, domain, county: business.sub_jurisdiction ?? null, city: person.city ?? null,
        tradeSites: sector.trade, associationSites: sector.associations,
      }, depth);
      const hits: Array<SearchHit & { group: number }> = [];
      for (const { group, q } of queries) hits.push(...(await webSearch(ctx, q, budget)).hits.map((h) => ({ ...h, group })));
      await ctx.runMutation(internal.prospect.contactEvidence.recordSearchKeysInternal, { contactId, keys: queries.map(({ q }) => searchCacheKey(q)) });
      rc.log("info", "searched", { depth, queries: queries.length, live: budget.used, results: hits.length });
      // Out of searches isn't the same as "nothing about this person exists".
      if (hits.length === 0 && budget.noEngine) {
        return await done("error", `Niciun serviciu de căutare nu a răspuns${budget.failure ? ` (${budget.failure})` : ""}. Nu s-a salvat nimic; încercați din nou mai târziu.`);
      }

      const picked = selectHits(hits, (url) => {
        const host = hostOf(url);
        return !host || isDirectoryHost(host);
      }, depth);
      rc.log("info", "selected", { articles: picked.articles.length, videos: picked.videos.length, linkedin: picked.linkedin.length });

      // --- fetch --------------------------------------------------------------
      rc.log("info", "step", { id: "fetch" });
      // Source 1 comes from pages already read for the company summary, when there are any.
      const sitePages = (await ctx.runQuery(internal.prospect.companyEvidence.forLeadInternal, { leadId })).filter((r) => r.kind === "website");
      const siteDef = RESEARCH_SOURCES.find((s) => s.id === 1)!;
      const stored: Gathered[] = sitePages.map((r) => ({
        doc: { kind: "article", url: r.url, title: r.title, text: r.text }, publishedAt: null, source: siteDef,
      }));
      const storedUrls = new Set(sitePages.map((r) => r.url));
      const [fetched, videos] = await Promise.all([
        mapLimit(picked.articles.filter((h) => !storedUrls.has(h.link)), FETCH_CONCURRENCY, readArticle),
        mapLimit(picked.videos, FETCH_CONCURRENCY, readVideo),
      ]);
      const articles = [...stored, ...fetched];
      const skipped: string[] = [];
      if (picked.videos.length > 0 && !hasTranscriptKey()) skipped.push("transcrieri video (fără cheie Supadata)");
      rc.log("info", "fetched", {
        articles: articles.filter((a) => a.doc.kind === "article").length,
        transcripts: videos.filter((a) => a.doc.kind === "transcript").length,
      });

      // --- linkedin -----------------------------------------------------------
      let fullPosts: Gathered[] = [];
      if (opts.includeLinkedInPosts) {
        rc.log("info", "step", { id: "linkedin" });
        if (!linkedinUrl) {
          skipped.push("postări LinkedIn complete (contactul nu are URL de profil)");
        } else {
          const res = await fetchLinkedInPosts(linkedinUrl);
          if (res.ok) {
            fullPosts = res.posts.map((post) => ({
              doc: { kind: "linkedin_post", url: post.url, title: null, text: post.text, authorUrl: post.authorUrl },
              publishedAt: post.publishedAt,
              source: null,
            }));
            rc.log("info", "linkedin_posts", { posts: fullPosts.length });
          } else {
            skipped.push(`postări LinkedIn complete (${res.reason})`);
            rc.log("warn", "linkedin_posts_failed", { reason: res.reason });
          }
        }
      }
      // Full posts replace the snippets of the same posts. Profile snippets stay.
      const linkedinSnippets: Gathered[] = picked.linkedin
        .filter((h) => !(fullPosts.length > 0 && routeHit(h.link) === "linkedin_post"))
        .map((h) => ({
          doc: { kind: routeHit(h.link) === "linkedin_post" ? "linkedin_post" : "snippet", url: h.link, title: h.title || null, text: h.snippet },
          publishedAt: null,
          source: h.source,
        }));

      // --- identify -----------------------------------------------------------
      rc.log("info", "step", { id: "identify" });
      const accepted: ResearchSource[] = [];
      const sourceIds = new Map<string, number | null>();
      const probable: Array<{ g: Gathered; rapportEligible: boolean }> = [];
      const trim = (g: Gathered): string => {
        if (g.source?.authorship === "activity") return activityExcerpt(g.doc.text, variants, g.source.windowRadius);
        if (g.doc.kind !== "article") return g.doc.text;
        return windowAroundName(g.doc.text, variants, g.source?.windowRadius, ARTICLE_MAX_CHARS);
      };
      const accept = (g: Gathered, identity: "confirmed" | "probable", rapportEligible: boolean, text: string) => {
        accepted.push({ url: g.doc.url, kind: g.doc.kind, title: g.doc.title, text, identity, publishedAt: g.publishedAt, rapportEligible });
        sourceIds.set(g.doc.url, g.source?.id ?? null);
      };
      for (const g of [...articles, ...videos, ...fullPosts, ...linkedinSnippets]) {
        const verdict = classifyIdentity(g.doc, person);
        const text = trim(g);
        // Checked on the whole page, because trimming can remove the title line or opening.
        const rapportEligible = verdict.selfAuthored
          || (g.source?.authorship === "self" && nameIsAuthor(g.doc, variants, g.authorMeta))
          || g.source?.authorship === "activity";
        if (verdict.identity === "rejected" || !text.trim()) {
          rc.log("info", "source_rejected", { host: hostOf(g.doc.url), reason: verdict.identity === "rejected" ? verdict.reason : "name only in the title" });
        } else if (verdict.identity === "confirmed") {
          accept(g, "confirmed", rapportEligible, text);
        } else {
          probable.push({ g: { ...g, doc: { ...g.doc, text } }, rapportEligible });
        }
      }

      if (probable.length > 0) {
        const batch = probable.slice(0, MAX_IDENTITY_DOCS);
        const res = await askJson<unknown>(ctx, {
          system: IDENTITY_SYSTEM,
          user: buildIdentityPrompt(person, batch.map((b) => b.g.doc)),
          maxTokens: 300,
          cache: false,
        });
        const same = parseIdentityAnswer(res?.value ?? null, batch.length);
        batch.forEach((b, i) => {
          if (same.has(i)) accept(b.g, "probable", b.rapportEligible, b.g.doc.text);
          else rc.log("info", "source_rejected", { host: hostOf(b.g.doc.url), reason: res ? "Haiku: a different person" : "identity check unavailable" });
        });
      }
      rc.log("info", "identified", { kept: accepted.length, confirmed: accepted.filter((s) => s.identity === "confirmed").length });

      // --- ai -----------------------------------------------------------------
      const model = await modelFor(ctx, "contactResearch", opts.model);
      let raw: RawResearch = {};
      if (accepted.length > 0) {
        rc.log("info", "step", { id: "ai" });
        const res = await askJson<RawResearch>(ctx, {
          system: CONTACT_RESEARCH_SYSTEM,
          user: buildResearchPrompt({ fullName, company, title: person.title ?? null }, accepted),
          maxTokens: 3000,
          model,
          effort: "medium",
          cache: false,
        });
        if (!res) return await done("error", "Modelul nu a returnat un rezumat (refuz, limită de rată sau răspuns care nu e JSON). Nu s-a salvat nimic; încercați din nou.");
        raw = res.value;
      }

      // --- verify -------------------------------------------------------------
      rc.log("info", "step", { id: "verify" });
      const verified = verifyResearch(raw, { sources: accepted });
      const { dropped, ...blocks } = verified;
      // Dropped items can hold the very text the verifier refused to keep, so log only the reason.
      for (const d of dropped) rc.log("warn", "claim_dropped", { block: d.block, why: d.why });

      // --- save ---------------------------------------------------------------
      rc.log("info", "step", { id: "save" });
      const { saved } = await ctx.runMutation(internal.prospect.contactEvidence.saveResearchInternal, {
        contactId, leadId, runId, ulid: newUlid(),
        evidence: accepted.map((s) => ({ kind: s.kind, url: s.url, title: s.title?.slice(0, 300) ?? null, text: s.text, identity: s.identity, publishedAt: s.publishedAt })),
        payload: {
          ...blocks,
          lead_id: leadId,
          company,
          model,
          dropped_count: dropped.length,
          skipped,
          search_incomplete: budget.noEngine,
          sources: accepted.map((s) => ({ url: s.url, kind: s.kind, title: s.title?.slice(0, 300) ?? null, identity: s.identity, published_at: s.publishedAt, source_id: sourceIds.get(s.url) ?? null })),
          search_depth: depth,
        },
      });
      if (!saved) return await done("error", "Cercetarea a fost blocată în timpul rulării, așa că nu s-a păstrat nimic.");

      const m = meterFor(ctx);
      rc.log("info", "usage", { model, inputTokens: m.inputTokens, outputTokens: m.outputTokens });
      const items = RESEARCH_BLOCKS.reduce((n, b) => n + blocks[b].length, 0);
      const notes = [
        dropped.length ? `Afirmații neverificate eliminate: ${dropped.length}.` : "",
        budget.noEngine ? "Căutarea s-a oprit pe parcurs, așa că rezultatul poate fi incomplet." : "",
        skipped.length ? `Omise: ${skipped.join("; ")}.` : "",
      ].filter(Boolean).join(" ");
      const head = accepted.length === 0
        ? "Nu s-a găsit nimic public care să poată fi legat de această persoană."
        : `${roCount(items, "element", "elemente")} din ${roCount(accepted.length, "sursă", "surse")}.`;
      await done("ok", notes ? `${head} ${notes}` : head, { contactId, leadId, model, sources: accepted.length, items, dropped: dropped.length, skipped });
    } catch (err) {
      await done("error", (err as Error).message.replace(/^.*Uncaught Error: /, ""));
    }
  },
});
