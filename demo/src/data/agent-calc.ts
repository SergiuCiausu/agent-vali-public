/** The real core code run over the invented data in agent.ts. Pure; the pages only render it. */
import { compareQuotes, normalizedForRanking, type CmpOptions } from "@core/compare_quotes";
import { optionReasons, rankQuotes, DEFAULT_WEIGHTS, type Weights } from "@core/rank_quotes";
import { offerProgress } from "@core/offer_progress";
import { quotesReadiness } from "@core/quote_rules";
import { DEFAULT_OFFER_SETTINGS } from "@core/offer_math";
import { DEMO_TODAY, ITEMS, PROVIDERS, QUOTES, RATES, RFQS, SITE_VAT } from "./agent";

export function comparison(weights: Weights = DEFAULT_WEIGHTS) {
  const o: CmpOptions = {
    rates: RATES,
    vatPct: DEFAULT_OFFER_SETTINGS.vatPct,
    siteVat: SITE_VAT,
    ratings: Object.fromEntries(PROVIDERS.map((p) => [p.id, p.rating])),
    weights,
    today: DEMO_TODAY,
  };
  const pieces = compareQuotes(ITEMS, QUOTES, o);
  const ranking = rankQuotes(
    ITEMS.map((i) => ({ id: i.id, description: i.description, qty: i.qty })),
    normalizedForRanking(ITEMS, QUOTES, o),
    PROVIDERS,
    RATES,
    weights,
  );
  const cheapest = Math.min(...ranking.options.map((x) => x.totalRon));
  const options = ranking.options.map((x) => ({ ...x, reasons: optionReasons(x, cheapest) }));
  const progress = offerProgress(ITEMS.map((i) => i.id), RFQS, QUOTES.filter((q) => !q.superseded).map((q) => ({ providerId: q.providerId, needItemId: q.needItemId, status: q.status })), DEMO_TODAY);
  const readiness = quotesReadiness(ITEMS.map((i) => i.id), RFQS, QUOTES.filter((q) => q.status === "confirmed" && !q.superseded), DEMO_TODAY);
  return { pieces, ranking: { ...ranking, options }, progress, readiness };
}

export const providerName = (id: string) => PROVIDERS.find((p) => p.id === id)?.name ?? RFQS.find((r) => r.providerId === id)?.provider ?? id;
export const itemName = (id: string) => ITEMS.find((i) => i.id === id)?.description ?? id;
