/**
 * W4 (docs/web-scout-plan.md §4): everything the comparison needs for a deal,
 * loaded once and used by the quotes panel (quotes.forDeal), the offer options
 * (offers.ranking) and the assistant's compareQuotes, so they compare the same
 * prices the same way.
 */
import type { QueryCtx } from "./_readOnly";
import type { Doc } from "./_generated/dataModel";
import { latestRates } from "./fx";
import { orgSettings } from "./settings";
import type { ProductPage } from "../packages/core/src/product_page";
import { bucharestDay, formatMoney } from "../packages/core/src/format";
import { compareQuotes, normalizedForRanking, type CmpItem, type CmpOptions, type CmpPiece, type CmpQuote } from "../packages/core/src/compare_quotes";

export function cmpQuote(q: Doc<"quotes">): CmpQuote {
  return {
    id: q._id,
    needItemId: q.needItemId,
    providerId: q.providerId,
    unitPrice: q.unitPrice,
    currency: q.currency,
    qty: q.qty,
    unit: q.unit,
    packQty: q.packQty ?? null,
    vatIncluded: q.vatIncluded ?? null,
    deliveryCost: q.deliveryCost,
    leadTimeDays: q.leadTimeDays,
    validUntil: q.validUntil,
    source: q.source,
    status: q.status,
    superseded: !!q.supersededBy,
  };
}

export const cmpItem = (i: Doc<"needItems">): CmpItem => ({ id: i._id, qty: i.qty, unit: i.unit });

export async function compareInputs(ctx: QueryCtx, quotes: Doc<"quotes">[]) {
  const providerIds = [...new Set(quotes.map((q) => q.providerId))];
  const providers = (await Promise.all(providerIds.map((id) => ctx.db.get(id)))).filter((p): p is Doc<"providers"> => !!p);
  const siteVat: Record<string, boolean | null> = {};
  for (const id of providerIds) {
    const v = (await ctx.db.query("siteProfiles").withIndex("by_provider", (q) => q.eq("providerId", id)).first())?.vatDefault ?? null;
    siteVat[id] = v === "cu" ? true : v === "fara" ? false : null;
  }
  const fx = await latestRates(ctx);
  const { offer: settings } = await orgSettings(ctx);
  const opts: CmpOptions = {
    rates: fx?.rates ?? { RON: 1 },
    vatPct: settings.vatPct,
    siteVat,
    ratings: Object.fromEntries(providers.map((p) => [p._id, p.rating])),
    weights: settings.weights,
    today: bucharestDay(),
  };
  return { providers, fx, settings, opts };
}

export { compareQuotes, normalizedForRanking };

const ron = (n: number | null) => (n === null ? null : formatMoney(n, "RON"));

const KIND_TEXT = { oferta: "ofertă", listat: "preț listat" } as const;
const SOURCE_TEXT: Record<Doc<"quotes">["source"], string> = { email_ai: "email", manual: "introdus", manual_ai: "conversație", web: "site" };

/** The comparison table rows, formatted, for one piece. */
export function comparisonView(piece: CmpPiece, quotes: Map<string, Doc<"quotes">>, names: Map<string, string>, item: Doc<"needItems">, pages: Map<string, ProductPage>) {
  return {
    itemId: piece.itemId,
    bestQuoteId: piece.bestQuoteId,
    rows: piece.rows.map((r) => {
      const q = quotes.get(r.quoteId)!;
      return {
        quoteId: r.quoteId,
        provider: names.get(r.providerId) ?? "?",
        /** The product's page on the supplier's site (_productPage.ts). */
        page: pages.get(r.quoteId) ?? null,
        kind: r.kind,
        kindText: KIND_TEXT[r.kind],
        sourceText: SOURCE_TEXT[q.source],
        status: r.status,
        superseded: r.superseded,
        unitText: r.unitRonNet === null ? null : `${ron(r.unitRonNet)}${item.unit ? ` / ${item.unit}` : ""}`,
        lineText: ron(r.lineRonNet),
        deliveryText: r.deliveryShareRon > 0 ? ron(r.deliveryShareRon) : null,
        totalRon: r.totalRon,
        totalText: ron(r.totalRon),
        packsText: r.packs !== null && q.packQty ? `${r.packs} × ${q.packQty} ${item.unit ?? ""}`.trim() : null,
        originalText: `${formatMoney(q.unitPrice, q.currency)}${q.packQty ? ` / ${q.packQty} ${item.unit ?? ""}`.trimEnd() : q.unit ? ` / ${q.unit}` : ""}${q.vatIncluded === true ? " cu TVA" : q.vatIncluded === false ? " fără TVA" : ""}`,
        leadText: r.leadTimeDays === null ? null : `${r.leadTimeDays} ${r.leadTimeDays === 1 ? "zi" : "zile"}`,
        expired: r.expired,
        cheapest: r.cheapest,
        fastest: r.fastest,
        best: r.best,
        reasons: r.reasons,
        flags: r.flags,
      };
    }),
  };
}
