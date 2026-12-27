/**
 * Top 3 per piece (web-scout-plan.md §2 "Top 3"): matches that aren't "no",
 * one per supplier, compared in lei without VAT for the quantity the piece
 * needs (whole packs: a 60 m need on 100 m rolls costs one roll). Pure.
 */
import { toRon, type Rates } from "../../core/src/fx_rates.ts";
import type { Find } from "./find.ts";
import { fold } from "./html.ts";
import type { MatchResult, Piece } from "./match.ts";
import type { PackUnit } from "./units.ts";

export type SupplierFind = Find & { providerId: string; providerName: string | null };
export type Scored = SupplierFind & { match: MatchResult };

export type Offer = {
  providerId: string;
  providerName: string | null;
  find: Scored;
  /** Per the piece's unit (per m, per buc…), lei without VAT; null when it can't be worked out. */
  unitRonNet: number | null;
  /** Packs to buy for the piece's quantity, when sold in packs. */
  packs: number | null;
  /** For the piece's quantity, lei without VAT. */
  totalRonNet: number | null;
  /** What the user should check: VAT assumed, currency assumed, units that don't convert. */
  flags: string[];
};

const UNIT: Record<string, PackUnit> = {
  m: "m", ml: "m", metri: "m", metru: "m", mtr: "m", "m.": "m",
  buc: "buc", "buc.": "buc", bucati: "buc", bucata: "buc", pcs: "buc", pc: "buc", bc: "buc", set: "buc", stk: "buc", "stk.": "buc", stuck: "buc", ea: "buc",
  kg: "kg", l: "l", litri: "l", mp: "mp", m2: "mp",
};

export function pieceUnit(u: string | null | undefined): PackUnit | null {
  return u ? (UNIT[fold(u).replace(/\s+/g, "")] ?? null) : null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export type PriceOptions = { rates: Rates; vatPct: number };

export function priceOffer(piece: Piece, f: Scored, o: PriceOptions): Offer {
  const flags: string[] = [];
  const out: Offer = { providerId: f.providerId, providerName: f.providerName, find: f, unitRonNet: null, packs: null, totalRonNet: null, flags };
  if (f.price == null) return out;

  const cur = (f.currency ?? "RON").toUpperCase();
  if (!f.currency) flags.push("monedă presupusă RON");
  const ron = cur === "RON" ? f.price : toRon(f.price, cur, o.rates);
  if (ron == null) {
    flags.push(`fără curs pentru ${cur}`);
    return out;
  }
  // Sites that don't say are treated as without VAT and flagged; with VAT is taken out.
  const net = f.vatIncluded === true ? ron / (1 + o.vatPct / 100) : ron;
  if (f.vatIncluded == null) flags.push("TVA necunoscut");
  else if (f.vatFrom === "site") flags.push("TVA după obiceiul site-ului");

  const want = pieceUnit(piece.unit);
  const qty = piece.qty && piece.qty > 0 ? piece.qty : null;
  if (f.packQty && f.packUnit) {
    if (want && want !== f.packUnit) {
      flags.push(`se vinde la ${f.packQty} ${f.packUnit}, piesa e în ${want}`);
      return out;
    }
    out.unitRonNet = round2(net / f.packQty);
    if (qty) {
      out.packs = Math.ceil(qty / f.packQty - 1e-9);
      out.totalRonNet = round2(out.packs * net);
    }
  } else {
    // One sale unit = one of the piece's units (the usual case: buc).
    if (want && want !== "buc") flags.push(`unitate de vânzare neclară (piesa e în ${want})`);
    out.unitRonNet = round2(net);
    if (qty) out.totalRonNet = round2(qty * net);
  }
  return out;
}

const VERDICT_RANK = { yes: 0, equivalent: 1, unsure: 2, no: 3 } as const;

/** Best first: a sure match, then the lowest cost for the quantity, then the closer name, then in stock. */
export function compareOffers(a: Offer, b: Offer): number {
  const v = VERDICT_RANK[a.find.match.verdict] - VERDICT_RANK[b.find.match.verdict];
  if (v) return v;
  const ca = a.totalRonNet ?? a.unitRonNet;
  const cb = b.totalRonNet ?? b.unitRonNet;
  if (ca != null && cb != null && ca !== cb) return ca - cb;
  if ((ca == null) !== (cb == null)) return ca == null ? 1 : -1;
  if (a.find.match.score !== b.find.match.score) return b.find.match.score - a.find.match.score;
  const stock = (x: Offer) => (x.find.availability === "in_stock" ? 0 : x.find.availability === "out_of_stock" ? 2 : 1);
  return stock(a) - stock(b);
}

export function topOffers(piece: Piece, finds: Scored[], o: PriceOptions & { n?: number }): { top: Offer[]; others: Offer[] } {
  const offers = finds
    .filter((f) => f.match.verdict !== "no" && f.price != null)
    .map((f) => priceOffer(piece, f, o))
    .sort(compareOffers);
  const top: Offer[] = [];
  const others: Offer[] = [];
  const used = new Set<string>();
  for (const x of offers) {
    if (top.length < (o.n ?? 3) && !used.has(x.providerId)) {
      top.push(x);
      used.add(x.providerId);
    } else others.push(x);
  }
  return { top, others };
}
