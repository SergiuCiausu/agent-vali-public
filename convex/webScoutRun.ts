"use node";
/**
 * The web scout's background jobs (docs/web-scout-plan.md W3), started by
 * webScout.start:
 * - `supplier`: one supplier's site × every piece of the deal. Polite fetching
 *   (robots.txt, 1 request/s, GET only, no cookies), at most a few product
 *   pages per piece, stopped before Convex's 10-minute limit.
 * - `finish`: when every supplier is in, the borderline matches go to Claude
 *   (when the run asked for it), then the top 3 per piece (packages/scout).
 * Page text is untrusted: the scout's Claude prompts fence it (untrusted.ts).
 */
import Anthropic from "@anthropic-ai/sdk";
import { v } from "convex/values";
import { internalAction, type ActionCtx } from "./_readOnly";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { budgetBlock } from "./claudeLog";
import { logScoutUsage } from "./_scoutUsage";
import { Fetcher } from "../packages/scout/src/fetcher.ts";
import { memoryCache } from "../packages/scout/src/memory_cache.ts";
import { searchSite } from "../packages/scout/src/search_site.ts";
import { matchFind, pieceQuery, type Piece } from "../packages/scout/src/match.ts";
import { topOffers, type Offer, type Scored } from "../packages/scout/src/rank.ts";
import { claudeJudge, claudeReader, claudeSearcher, SCOUT_MODEL } from "../packages/scout/src/claude.ts";
import type { AiUsage } from "../packages/scout/src/ai.ts";
import type { Find, StrategyName } from "../packages/scout/src/find.ts";
import type { SiteProfile } from "../packages/scout/src/profile.ts";
import type { Availability } from "../packages/scout/src/extract.ts";
import type { PackUnit } from "../packages/scout/src/units.ts";
import { asked, catalogSource, guestNote, perTerm, termsFor, translatorFor, USER_AGENT, minIntervalMs, type CatalogPiece } from "./_catalogSearch";
import { adapterFor, catalogFind, type AdapterInfo, type CatalogRow } from "../packages/scout/src/adapters/index.ts";
import { sameKindOnly } from "../packages/scout/src/kind.ts";

/** Stop starting new pieces after this; Convex stops an action at 10 minutes. */
const DEADLINE_MS = 7 * 60_000;
const MAX_PAGES_PER_PIECE = 4;
/** Catalog products kept per piece from each source (live search, saved catalog) before matching. */
const CATALOG_PER_PIECE = 30;

async function logUsage(ctx: ActionCtx, ownerEmail: string, usage: AiUsage[]) {
  await logScoutUsage(ctx, ownerEmail, usage, SCOUT_MODEL);
}

/** Claude for this job, or why not. */
export async function claudeFor(ctx: ActionCtx, wanted: boolean, ownerEmail: string): Promise<{ client: Anthropic | null; note: string | null }> {
  if (!wanted) return { client: null, note: null };
  if (!process.env.ANTHROPIC_API_KEY) return { client: null, note: "fără Claude: ANTHROPIC_API_KEY lipsește din Convex" };
  const blocked = await budgetBlock(ctx, ownerEmail);
  if (blocked) return { client: null, note: `fără Claude: ${blocked}` };
  return { client: new Anthropic(), note: null };
}

function row(pieceId: string, f: Find, piece: Piece) {
  const m = matchFind(piece, f);
  return {
    needItemId: pieceId as Id<"needItems">,
    url: f.url,
    title: f.title,
    sku: f.sku,
    gtin: f.gtin,
    brand: f.brand,
    price: f.price,
    currency: f.currency,
    vatIncluded: f.vatIncluded,
    vatFrom: f.vatFrom,
    availability: f.availability,
    leadTimeDays: f.leadTimeDays ?? null,
    leadTimeText: f.leadTimeText ? f.leadTimeText.slice(0, 120) : null,
    packQty: f.packQty,
    packUnit: f.packUnit,
    extractedBy: f.extractedBy,
    strategy: f.strategy,
    verdict: m.verdict,
    score: m.score,
    reasons: m.reasons,
  };
}

/** Live search per piece through the adapter, plus the saved catalog; a login when the environment has one. */
async function catalogFinds(
  ctx: ActionCtx,
  c: { providerId: Id<"providers">; ownerEmail: string; pieces: CatalogPiece[] },
  adapter: AdapterInfo,
): Promise<{ finds: ReturnType<typeof row>[]; profile: null; pages: number; note: string | null; failed: boolean }> {
  const started = Date.now();
  const { src, open, close } = catalogSource(ctx, adapter);
  const finds: ReturnType<typeof row>[] = [];
  const notes: string[] = [`catalog ${adapter.label}`];
  let failed = false;
  let searched = 0;
  // A catalog in another language: Claude Haiku names each piece in it, once (small, cheap; within the daily cap).
  const translator = translatorFor(ctx, c.ownerEmail);
  const untranslated: string[] = [];
  let uncoded = 0;
  try {
    const refused = await open();
    if (refused) notes.push(refused);
    const currency = await src.currency();
    const guest = guestNote(adapter, src.loggedIn);
    notes.push(guest ?? "prețurile contului");
    for (const p of c.pieces) {
      if (Date.now() - started > DEADLINE_MS) {
        notes.push(`timp depășit: ${c.pieces.length - searched} piese necăutate`);
        break;
      }
      const q = pieceQuery(p);
      let alt: Piece["alt"] = null;
      // The words to search with, best first; the piece's own text last (a code, a brand still finds it).
      let queries = adapter.words ? adapter.words.terms(p.description, p.specs, p.brand) : [q];
      if (adapter.words?.codesOnly && !queries.length) uncoded++;
      const want = asked(adapter, p.description, p.specs ?? null);
      if (adapter.lang !== "ro") {
        const t = await termsFor(ctx, p, adapter.lang, translator.get);
        if (t.terms.length) {
          alt = { lang: adapter.lang, terms: t.terms };
          queries = [...t.terms, q];
        } else untranslated.push(`${p.description.slice(0, 40)}${t.why ? ` (${t.why})` : ""}`);
      }
      const byCode = new Map<string, CatalogRow>();
      let used = q;
      let askedClaude = false;
      for (let i = 0; i <= queries.length; i++) {
        // A Romanian catalog that knows none of the piece's words: the names it may use instead.
        if (i === queries.length && adapter.words && !adapter.words.codesOnly && !byCode.size && !askedClaude) {
          askedClaude = true;
          queries = [...new Set([...queries, ...(await termsFor(ctx, p, adapter.lang, translator.get, `ro:${adapter.name}`)).terms])];
        }
        const term = queries[i];
        if (!term) break;
        try {
          // A catalog listed by name starts with accessories: read more, keep the ones that fit best.
          const got = await src.search(term, adapter.words ? perTerm(adapter) : CATALOG_PER_PIECE, currency, Date.now() + 60_000);
          const best = adapter.words ? got.filter((r) => want.kind(r) !== "other" && (!want.need || want.fits(r) > 0)).sort((a, b) => Number(want.good(b)) - Number(want.good(a)) || want.fits(b) - want.fits(a) || a.name.length - b.name.length).slice(0, CATALOG_PER_PIECE) : got;
          for (const r of best) byCode.set(r.supplierCode, r);
        } catch (err) {
          notes.push(`căutare: ${(err as Error).message?.slice(0, 120)}`);
          break;
        }
        if (adapter.words ? [...byCode.values()].some(want.good) : byCode.size) {
          used = term;
          break;
        }
      }
      // The saved catalog wins when the live row has no price, or only a public one
      // while the saved one is the account's (this job couldn't log in).
      for (const term of queries.length ? queries : [q]) {
        const stored = await ctx.runQuery(internal.catalog.searchStored, { providerId: c.providerId, query: term, limit: CATALOG_PER_PIECE });
        for (const { priceFromAccount, ...r } of stored) {
          const live = byCode.get(r.supplierCode);
          const better = r.price != null && (live?.price == null || (priceFromAccount && !src.loggedIn));
          if (!live || better) byCode.set(r.supplierCode, r);
        }
        if (stored.length) break;
      }
      searched++;
      // Only the kind of product the piece is (a chain, not "Roata de lant"); the category helps
      // decide. Pieces are written in Romanian, so only for sites whose names are too.
      const rows = [...byCode.values()];
      const kept = adapter.lang === "ro" ? sameKindOnly(adapter.words?.name(p.description) ?? p.description, rows, "ro").kept : rows;
      const piece: Piece = { ...p, alt };
      for (const r of kept) finds.push(row(p.id, catalogFind(r, used), piece));
    }
    if (uncoded) notes.push(`${uncoded} ${uncoded === 1 ? "piesă necăutată: nu are" : "piese necăutate: nu au"} cod`);
    if (untranslated.length) {
      notes.push(`căutat în română, fără termeni în ${adapter.lang === "de" ? "germană" : "engleză"}: ${untranslated.slice(0, 3).join("; ")}${untranslated.length > 3 ? ` și încă ${untranslated.length - 3}` : ""}`);
    }
    for (const w of (src.warnings ?? []).slice(0, 2)) notes.push(w);
    if (src.loggedIn && finds.length > 0 && finds.every((f) => f.price == null)) {
      notes.push((await src.priceProblem?.()) ?? "cont conectat, dar fără prețuri");
    }
  } catch (err) {
    failed = true;
    notes.push(`eroare: ${(err as Error).message?.slice(0, 160) ?? "necunoscută"}`);
  } finally {
    await close();
    await translator.log();
  }
  return { finds, profile: null, pages: src.requests, note: notes.join("; "), failed };
}

export const supplier = internalAction({
  args: { runId: v.id("webScoutRuns"), providerId: v.id("providers") },
  handler: async (ctx, { runId, providerId }) => {
    const c = await ctx.runQuery(internal.webScout.supplierContext, { runId, providerId });
    if (!c) return;
    if (!(await ctx.runMutation(internal.webScout.markSupplier, { runId, providerId }))) return;
    // A supplier with a catalog adapter: its own search + the saved catalog, no page scraping.
    const adapter = adapterFor(c.website);
    if (adapter) {
      await ctx.runMutation(internal.webScout.saveSupplier, { runId, providerId, ...(await catalogFinds(ctx, c, adapter)) });
      return;
    }
    const started = Date.now();
    const usage: AiUsage[] = [];
    const notes: string[] = [];
    const ai = await claudeFor(ctx, c.ai, c.ownerEmail);
    if (ai.note) notes.push(ai.note);
    let client = ai.client;
    const tools = () => {
      if (!client) return { reader: null, searcher: null };
      const o = { client, onUsage: (u: AiUsage) => usage.push(u) };
      return { reader: claudeReader(o), searcher: claudeSearcher({ ...o, maxUses: 2 }) };
    };
    const fetcher = new Fetcher({ userAgent: USER_AGENT, cache: memoryCache(), minIntervalMs: minIntervalMs() });
    let profile = (c.profile as SiteProfile | null) ?? null;
    const finds: ReturnType<typeof row>[] = [];
    let pages = 0;
    let failed = false;
    let searched = 0;
    try {
      for (const p of c.pieces) {
        if (Date.now() - started > DEADLINE_MS) {
          notes.push(`timp depășit: ${c.pieces.length - searched} ${c.pieces.length - searched === 1 ? "piesă necăutată" : "piese necăutate"}`);
          break;
        }
        const r = await searchSite(fetcher, { website: c.website, name: c.name }, pieceQuery(p), { ...tools(), maxPages: MAX_PAGES_PER_PIECE, profile });
        searched++;
        profile ??= r.profile;
        pages += r.pagesRead;
        for (const f of r.finds) finds.push(row(p.id, f, p));
        if (profile && profile.reachable !== "ok") {
          failed = true;
          notes.push(...profile.notes.slice(0, 2));
          break;
        }
        // Claude's spend is checked between pieces, so a long run stops at the daily cap.
        if (client && usage.length) {
          await logUsage(ctx, c.ownerEmail, usage);
          const blocked = await budgetBlock(ctx, c.ownerEmail);
          if (blocked) {
            client = null;
            notes.push(`Claude oprit: ${blocked}`);
          }
        }
      }
      if (!failed && profile?.signals.loginForPrice) notes.push("prețuri doar după autentificare");
    } catch (err) {
      failed = true;
      notes.push(`eroare: ${(err as Error).message?.slice(0, 160) ?? "necunoscută"}`);
    }
    await logUsage(ctx, c.ownerEmail, usage);
    await ctx.runMutation(internal.webScout.saveSupplier, {
      runId,
      providerId,
      finds,
      // JSON round trip: no undefined fields in what Convex stores.
      profile: profile ? JSON.parse(JSON.stringify(profile)) : null,
      pages,
      note: notes.length ? [...new Set(notes)].join("; ") : null,
      failed,
    });
  },
});

export const finish = internalAction({
  args: { runId: v.id("webScoutRuns") },
  handler: async (ctx, { runId }) => {
    const c = await ctx.runQuery(internal.webScout.finishContext, { runId });
    if (!c) return;
    try {
      const usage: AiUsage[] = [];
      const ai = await claudeFor(ctx, c.ai, c.ownerEmail);
      const judge = ai.client ? claudeJudge({ client: ai.client, onUsage: (u) => usage.push(u) }) : null;
      const results: {
        id: Id<"webFinds">; verdict: Scored["match"]["verdict"]; by: "rules" | "ai"; reasons: string[];
        rank: number | null; unitRonNet: number | null; totalRonNet: number | null; packs: number | null; flags: string[];
      }[] = [];

      for (const p of c.pieces) {
        const ids = new Map<Scored, Id<"webFinds">>();
        const scored: Scored[] = c.finds
          .filter((r) => r.needItemId === p.id)
          .map((r) => {
            // The site's VAT habit, set by the user, when the page didn't say.
            const vd = c.vatDefaults[r.providerId] ?? null;
            const vatIncluded = r.vatIncluded ?? (vd === "cu" ? true : vd === "fara" ? false : null);
            const s: Scored = {
              url: r.url, title: r.title, sku: r.sku, gtin: r.gtin, brand: r.brand, price: r.price, currency: r.currency,
              vatIncluded, vatFrom: r.vatIncluded != null ? r.vatFrom : vd ? "site" : null,
              availability: r.availability as Availability, packQty: r.packQty, packUnit: r.packUnit as PackUnit | null,
              extractedBy: r.extractedBy as Find["extractedBy"], strategy: r.strategy as StrategyName, queryHits: 0,
              signals: { vat: null, priceOnRequest: false, loginForPrice: false }, error: null,
              providerId: r.providerId, providerName: c.names[r.providerId] ?? null,
              match: { verdict: r.verdict, score: r.score, reasons: r.reasons, by: "rules" },
            };
            ids.set(s, r._id);
            return s;
          });

        const unsure = scored.filter((f) => f.match.verdict === "unsure" && f.price != null).slice(0, 30);
        if (judge && unsure.length) {
          try {
            const verdicts = await judge.judge({
              piece: { description: p.description, brand: p.brand ?? null, specs: p.specs ?? null },
              candidates: unsure.map((f, i) => ({ id: String(i), title: f.title, sku: f.sku, brand: f.brand, url: f.url })),
            });
            for (const j of verdicts) {
              const f = unsure[Number(j.id)];
              if (f) f.match = { verdict: j.sameProduct, score: f.match.score, reasons: [...f.match.reasons, j.why.slice(0, 200)], by: "ai" };
            }
          } catch (err) {
            // Left "unsure": ranked last, marked to check.
            console.warn("[scout] judge failed", (err as Error).message);
          }
        }

        const { top, others } = topOffers(p, scored, { rates: c.rates, vatPct: c.vatPct });
        const priced = new Map<Scored, { o: Offer; rank: number | null }>();
        top.forEach((o, i) => priced.set(o.find, { o, rank: i + 1 }));
        for (const o of others) priced.set(o.find, { o, rank: null });
        for (const s of scored) {
          const x = priced.get(s);
          results.push({
            id: ids.get(s)!,
            verdict: s.match.verdict,
            by: s.match.by,
            reasons: s.match.reasons.slice(0, 8),
            rank: x?.rank ?? null,
            unitRonNet: x?.o.unitRonNet ?? null,
            totalRonNet: x?.o.totalRonNet ?? null,
            packs: x?.o.packs ?? null,
            flags: x?.o.flags ?? [],
          });
        }
      }
      await logUsage(ctx, c.ownerEmail, usage);
      await ctx.runMutation(internal.webScout.applyResults, { runId, results });
    } catch (err) {
      console.error("[scout] finish failed", err);
      await ctx.runMutation(internal.webScout.failRun, { runId, error: `Clasamentul a eșuat: ${(err as Error).message ?? "eroare"}` });
    }
  },
});
