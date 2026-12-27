/**
 * One comparison for every price of a piece, whatever channel it came by
 * (docs/web-scout-plan.md §4): email reply, phone, pasted chat, typed in, or
 * listed on the supplier's site. Each is put on the same footing:
 * - lei at the BNR rate, without VAT (when the price includes it, or the
 *   site's habit says so; not said → taken as without VAT and flagged);
 * - per the piece's unit (a price per 100 m roll → per m), and for the
 *   piece's quantity in whole packs;
 * - plus the supplier's transport, spread over the pieces it priced.
 * The best per piece uses the same weights as the offer options, and
 * rank_quotes gets the same normalised prices (normalizedForRanking), so the
 * table and the options never disagree. Pure, tested.
 */
import { toRon, type Rates } from "./fx_rates";
import { DEFAULT_WEIGHTS, type Weights } from "./rank_quotes";

export type CmpItem = { id: string; qty: number | null; unit: string | null };

export type CmpQuote = {
  id: string;
  needItemId: string;
  providerId: string;
  unitPrice: number;
  currency: string;
  qty: number | null;
  unit: string | null;
  packQty: number | null;
  vatIncluded: boolean | null;
  deliveryCost: number | null;
  leadTimeDays: number | null;
  validUntil: string | null;
  source: "email_ai" | "manual" | "manual_ai" | "web";
  status: "proposed" | "confirmed" | "rejected";
  superseded: boolean;
};

export type CmpOptions = {
  rates: Rates;
  vatPct: number;
  /** Per supplier: its site's prices include VAT (true) or not (false), set by the user. For web prices only. */
  siteVat?: Record<string, boolean | null>;
  ratings?: Record<string, number | null>;
  weights?: Weights;
  /** YYYY-MM-DD, for expired offers. */
  today?: string;
};

export type Normalized = {
  /** Lei without VAT per the piece's unit. */
  unitRonNet: number | null;
  /** Lei without VAT for the piece's quantity (whole packs). */
  lineRonNet: number | null;
  packs: number | null;
  /** Transport for the whole order, lei without VAT. */
  deliveryRonNet: number;
  flags: string[];
};

const UNITS: Record<string, string> = {
  m: "m", ml: "m", metru: "m", metri: "m", mtr: "m", "m.l.": "m",
  buc: "buc", "buc.": "buc", bucata: "buc", bucati: "buc", pcs: "buc", pc: "buc", bc: "buc", "pc.": "buc",
  kg: "kg", l: "l", litru: "l", litri: "l", mp: "mp", m2: "mp", "m²": "mp",
  rola: "rola", role: "rola", colac: "rola", colaci: "rola",
  set: "set", seturi: "set", cutie: "cutie", cutii: "cutie", pachet: "pachet",
};

export function canonUnit(u: string | null | undefined): string | null {
  if (!u?.trim()) return null;
  const f = u.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, "");
  return UNITS[f] ?? f;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

function ronOf(amount: number, currency: string, rates: Rates): number | null {
  return currency.toUpperCase() === "RON" ? amount : toRon(amount, currency, rates);
}

/** One quote in lei without VAT, per the piece's unit and for its quantity. */
export function normalizeQuote(q: CmpQuote, item: CmpItem, o: CmpOptions): Normalized {
  const flags: string[] = [];
  const out: Normalized = { unitRonNet: null, lineRonNet: null, packs: null, deliveryRonNet: 0, flags };
  const ron = ronOf(q.unitPrice, q.currency, o.rates);
  if (ron === null) {
    flags.push(`fără curs BNR pentru ${q.currency}`);
    return out;
  }
  let vat = q.vatIncluded;
  if (vat === null && q.source === "web") {
    const site = o.siteVat?.[q.providerId];
    if (site !== undefined && site !== null) {
      vat = site;
      flags.push("TVA după obiceiul site-ului");
    }
  }
  if (vat === null) flags.push("TVA nespecificat (luat fără TVA)");
  const factor = vat ? 1 / (1 + o.vatPct / 100) : 1;
  const net = ron * factor;
  const delivery = q.deliveryCost ? ronOf(q.deliveryCost, q.currency, o.rates) : 0;
  out.deliveryRonNet = round2((delivery ?? 0) * factor);

  const pack = q.packQty && q.packQty > 0 ? q.packQty : null;
  const iu = canonUnit(item.unit);
  const qu = canonUnit(q.unit);
  if (!pack && iu && qu && iu !== qu) flags.push(`preț pe ${q.unit}, piesa e în ${item.unit}`);
  if (!pack && qu === "rola") flags.push("rolă fără lungime: verifică câți metri are");
  out.unitRonNet = round4(pack ? net / pack : net);
  const qty = item.qty ?? q.qty;
  if (qty && qty > 0) {
    if (pack) {
      out.packs = Math.ceil(qty / pack - 1e-9);
      out.lineRonNet = round2(out.packs * net);
    } else out.lineRonNet = round2(qty * net);
  }
  return out;
}

export type CmpRow = Normalized & {
  quoteId: string;
  providerId: string;
  /** "oferta": the supplier answered (email, phone, message, typed); "listat": only the website. */
  kind: "oferta" | "listat";
  status: CmpQuote["status"];
  superseded: boolean;
  /** This piece's share of the supplier's transport. */
  deliveryShareRon: number;
  totalRon: number | null;
  leadTimeDays: number | null;
  validUntil: string | null;
  expired: boolean;
  cheapest: boolean;
  fastest: boolean;
  best: boolean;
  /** Why it's the best, or how it compares to the cheapest. */
  reasons: string[];
  score: number | null;
};

export type CmpPiece = { itemId: string; rows: CmpRow[]; bestQuoteId: string | null };

/** Transport per supplier: the highest it quoted (usually per order, repeated on each line), as rank_quotes counts it. */
function deliveries(items: CmpItem[], quotes: CmpQuote[], o: CmpOptions) {
  const item = new Map(items.map((i) => [i.id, i]));
  const ron = new Map<string, number>();
  const pieces = new Map<string, Set<string>>();
  for (const q of quotes) {
    const it = item.get(q.needItemId);
    if (!it || q.status === "rejected" || q.superseded) continue;
    ron.set(q.providerId, Math.max(ron.get(q.providerId) ?? 0, normalizeQuote(q, it, o).deliveryRonNet));
    pieces.set(q.providerId, (pieces.get(q.providerId) ?? new Set()).add(q.needItemId));
  }
  return (providerId: string) => {
    const n = pieces.get(providerId)?.size ?? 0;
    return n ? round2((ron.get(providerId) ?? 0) / n) : 0;
  };
}

export function compareQuotes(items: CmpItem[], quotes: CmpQuote[], o: CmpOptions): CmpPiece[] {
  const share = deliveries(items, quotes, o);
  const w = o.weights ?? DEFAULT_WEIGHTS;
  return items.map((item) => {
    const rows: CmpRow[] = quotes
      .filter((q) => q.needItemId === item.id && q.status !== "rejected")
      .map((q) => {
        const n = normalizeQuote(q, item, o);
        const d = q.superseded ? 0 : share(q.providerId);
        const cost = n.lineRonNet ?? n.unitRonNet;
        return {
          ...n,
          quoteId: q.id,
          providerId: q.providerId,
          kind: q.source === "web" ? "listat" : "oferta",
          status: q.status,
          superseded: q.superseded,
          deliveryShareRon: d,
          totalRon: cost === null ? null : round2(cost + d),
          leadTimeDays: q.leadTimeDays,
          validUntil: q.validUntil,
          expired: !!(o.today && q.validUntil && q.validUntil < o.today),
          cheapest: false,
          fastest: false,
          best: false,
          reasons: [],
          score: null,
        };
      });

    const live = rows.filter((r) => !r.superseded && r.totalRon !== null);
    if (live.length) {
      const minTotal = Math.min(...live.map((r) => r.totalRon!));
      const leads = live.filter((r) => r.leadTimeDays !== null).map((r) => r.leadTimeDays!);
      const minLead = leads.length ? Math.min(...leads) : null;
      const sum = w.price + w.time + w.rating || 1;
      for (const r of live) {
        const price = r.totalRon! > 0 ? minTotal / r.totalRon! : 1;
        const time = minLead === null ? 0.5 : r.leadTimeDays === null ? 0.3 : Math.max(1, minLead) / Math.max(1, r.leadTimeDays);
        const rating = o.ratings?.[r.providerId];
        const rate = rating == null ? 0.5 : rating / 5;
        r.score = Math.round(((w.price * price + w.time * time + w.rating * rate) / sum) * 1000) / 1000;
        r.cheapest = r.totalRon === minTotal;
        r.fastest = minLead !== null && r.leadTimeDays === minLead && leads.length > 1;
        if (!r.cheapest && minTotal > 0) r.reasons.push(`+${Math.round(((r.totalRon! - minTotal) / minTotal) * 1000) / 10}% față de cel mai ieftin`);
      }
      // An expired offer or a listed price can still win, but it says so.
      const best = [...live].sort((a, b) => b.score! - a.score! || a.totalRon! - b.totalRon!)[0]!;
      best.best = true;
      const why: string[] = [];
      if (best.cheapest) why.push("cel mai mic total");
      if (best.fastest) why.push("cel mai rapid");
      if (!best.cheapest && !best.fastest) why.push("cel mai bun scor (preț, termen, rating)");
      if (best.kind === "listat") why.push("preț listat pe site, de cerut furnizorului");
      if (best.status === "proposed") why.push("neconfirmat încă");
      if (best.expired) why.push("oferta a expirat");
      best.reasons = why;
    }
    const order = (r: CmpRow) => (r.superseded ? 2 : r.totalRon === null ? 1 : 0);
    rows.sort((a, b) => order(a) - order(b) || (a.totalRon ?? 0) - (b.totalRon ?? 0));
    return { itemId: item.id, rows, bestQuoteId: rows.find((r) => r.best)?.quoteId ?? null };
  });
}

/**
 * The same normalised prices for rank_quotes: lei without VAT per the
 * piece's unit, whole packs folded into the unit price, transport without
 * VAT. A quote without a BNR rate is passed as it is, so rank_quotes lists
 * it as skipped.
 */
export function normalizedForRanking(items: CmpItem[], quotes: CmpQuote[], o: CmpOptions) {
  const item = new Map(items.map((i) => [i.id, i]));
  return quotes
    .filter((q) => item.has(q.needItemId) && !q.superseded && q.status !== "rejected")
    .map((q) => {
      const it = item.get(q.needItemId)!;
      const n = normalizeQuote(q, it, o);
      const qty = it.qty ?? q.qty;
      if (n.unitRonNet === null) return { id: q.id, needItemId: q.needItemId, providerId: q.providerId, unitPrice: q.unitPrice, currency: q.currency, qty: q.qty, deliveryCost: q.deliveryCost, leadTimeDays: q.leadTimeDays };
      // Not rounded: qty × this must give back the table's line total to the cent.
      const unit = n.lineRonNet !== null && qty ? n.lineRonNet / qty : n.unitRonNet;
      return { id: q.id, needItemId: q.needItemId, providerId: q.providerId, unitPrice: unit, currency: "RON", qty: q.qty, deliveryCost: n.deliveryRonNet, leadTimeDays: q.leadTimeDays };
    });
}
