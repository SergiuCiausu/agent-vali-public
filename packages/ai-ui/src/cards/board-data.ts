import type { DraftView, SupplierPick } from "./actions";
import type { MatchData, ProgressSupplier, WebFind, WebResultsData, WebSearchState } from "./data";
import type { NeedDetailView } from "./need-data";

/**
 * One opportunity's view (convex/dealBoard.ts), and the rules that put each
 * supplier once under each piece. Pure: tested in
 * apps/web/src/components/assistant/board.test.ts.
 */

export type BoardRequest = DraftView & {
  state: ProgressSupplier["state"];
  stateText: string;
  next: ProgressSupplier["next"];
  nextText: string;
  sentText: string | null;
  deadlineText: string | null;
  /** The email asks first which details the supplier needs. */
  asksDetails: boolean;
  /** "Site" requests: pieces not searched there yet. */
  unsearched: number;
};
export type BoardPrice = { id: string; providerId: string; provider: string; confirmed: boolean; text: string; leadText: string | null };
export type BoardItem = { id: string; kind: "piece" | "equipment"; description: string; qty: number | null; unit: string | null; components: string[] };
export type ByHand = { id: string; providerId: string | null; supplier: string | null; to: string | null; sentText: string | null; subject: string | null; text: string | null };
export type BoardData = {
  dealId: string;
  deal: string;
  client: string | null;
  stage: string | null;
  canAct: boolean;
  split: { status: string; questions: string[]; excluded: string[]; error: string | null } | null;
  /** The client's details missing before any request. */
  details?: NeedDetailView[];
  items: BoardItem[];
  requests: BoardRequest[];
  /** Per piece id. */
  prices: Record<string, BoardPrice[]>;
  byHand: ByHand[];
  canCompare: boolean;
  allIn: boolean;
};

export const canStillChange = (status: string) => status === "draft" || status === "failed";
/** Nothing more can be added to it. A "Site" request closed with its prices takes another piece. */
export const hasLeft = (d: Pick<DraftView, "status" | "viaSite">) => !canStillChange(d.status) && !d.viaSite;
export const hostOf = (url: string | null) => (url ?? "").toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0]!;

/** A supplier not asked about the piece yet, from the list, the web, or both. */
export type BoardOption = {
  key: string;
  who: string;
  name: string;
  website: string | null;
  email: string | null;
  verified: boolean;
  site: boolean;
  find: WebFind | null;
  /** Sells only the other kind, or was written to by hand. */
  note: string | null;
  /** Null: can't be ticked, its request left without this piece. */
  pick: SupplierPick | null;
  /** "Toți" ticks it: nobody wrote to it yet. */
  inAll: boolean;
};
export type BoardPiece = {
  item: BoardItem;
  requests: BoardRequest[];
  prices: BoardPrice[];
  /** Prices from suppliers without a request for it. */
  loose: BoardPrice[];
  options: BoardOption[];
  search: WebSearchState | null;
  /** Web finds past the ones read. */
  more: number;
  /** A price is confirmed. */
  done: boolean;
};

/** What needs the user first, then what waits, then what is over. */
const RANK: Record<BoardRequest["state"], number> = {
  to_check: 0, late: 1, offer_to_send: 2, needs_details: 2, failed: 3, draft: 4, site: 5, waiting: 6, done: 7, partial: 7, declined: 8,
};

export function boardPieces(board: BoardData, matches: MatchData | undefined, web: WebResultsData | undefined): BoardPiece[] {
  // The same supplier under its id in Furnizori, or under its site when it was only found on the web.
  const idOf = new Map<string, string>();
  const learn = (website: string | null | undefined, id: string) => {
    const h = hostOf(website ?? null);
    if (h && !idOf.has(h)) idOf.set(h, id);
  };
  for (const r of board.requests) learn(r.website, r.providerId);
  for (const it of matches?.items ?? []) for (const m of it.matches) learn(m.website, m.providerId);
  const whoIs = (f: WebFind) => f.providerId ?? idOf.get(hostOf(f.host)) ?? (hostOf(f.host) || f.id);
  const gone = new Set(board.requests.filter(hasLeft).map((r) => r.providerId));
  const wrote = new Map(board.byHand.flatMap((h) => (h.providerId ? [[h.providerId, h.sentText] as const] : [])));

  return board.items.map((item) => {
    const requests = board.requests.filter((r) => r.itemIds.includes(item.id)).sort((a, b) => RANK[a.state] - RANK[b.state]);
    const asked = new Set(requests.map((r) => r.providerId));
    const prices = board.prices[item.id] ?? [];
    const loose = prices.filter((p) => !asked.has(p.providerId));
    const taken = new Set([...asked, ...loose.map((p) => p.providerId)]);

    const options = new Map<string, BoardOption>();
    const add = (o: Omit<BoardOption, "note" | "pick" | "inAll">, pick: SupplierPick, note: string | null) => {
      const left = gone.has(o.who);
      const hand = wrote.has(o.who);
      options.set(o.who, {
        ...o,
        note: left ? "Cererea a plecat fără piesa asta" : hand ? `Scris manual${wrote.get(o.who) ? `, ${wrote.get(o.who)}` : ""}` : note,
        pick: left ? null : pick,
        inAll: !left && !hand,
      });
    };
    const otherKind = item.kind === "equipment" ? "Vinde doar piese" : "Vinde doar echipamente";
    for (const m of matches?.items.find((x) => x.id === item.id)?.matches ?? []) {
      if (taken.has(m.providerId)) continue;
      add(
        { key: `${item.id}|${m.providerId}`, who: m.providerId, name: m.name, website: m.website ?? null, email: m.email ?? null, verified: false, site: m.site ?? m.channel === "Site", find: null },
        { providerId: m.providerId, itemId: item.id },
        m.fit === "other" ? otherKind : null,
      );
    }
    const found = web?.items.find((x) => x.needItemId === item.id);
    for (const f of found?.results ?? []) {
      const who = whoIs(f);
      const known = options.get(who);
      if (taken.has(who) || known?.find) continue;
      // In the list and on the web: one tile, and the tick keeps what the search found (its page, its price).
      add(
        { key: f.id, who, name: known?.name ?? f.name, website: known?.website ?? f.website, email: known?.email ?? f.emails[0] ?? null, verified: f.verified, site: known?.site ?? f.site ?? (!f.emails.length && !f.phones.length), find: f },
        { resultId: f.id },
        known?.note ?? null,
      );
    }
    const list = [...options.values()];
    return {
      item, requests, prices, loose, search: found?.search ?? null, more: found?.more ?? 0,
      // The ones that can't be ticked last.
      options: [...list.filter((o) => o.pick), ...list.filter((o) => !o.pick)],
      done: prices.some((p) => p.confirmed),
    };
  });
}

/** What the card is about: ids of pieces, or of requests with them. */
export const isFocus = (p: BoardPiece, focus: string[] | undefined) => !!focus?.some((id) => id === p.item.id || p.requests.some((r) => r.id === id));

/** How many pieces without a price are open at first; the others are one line. */
export const OPEN_AT_FIRST = 5;

/** The pieces open at first: what was asked about, else the first ones still without a price. */
export function openAtFirst(pieces: BoardPiece[], focus: string[] | undefined): Set<string> {
  const about = pieces.filter((p) => isFocus(p, focus));
  return new Set((about.length ? about : pieces.filter((p) => !p.done).slice(0, OPEN_AT_FIRST)).map((p) => p.item.id));
}

const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

/** The line under the name: pieces, drafts, requests out, prices. */
export function boardSummary(b: BoardData): string {
  const pieces = b.items.filter((i) => i.kind === "piece").length;
  const equipment = b.items.length - pieces;
  const drafts = b.requests.filter((r) => canStillChange(r.status) && r.channel !== "web").length;
  const sent = b.requests.filter(hasLeft).length + b.byHand.length;
  const prices = Object.values(b.prices).flat().length;
  return [
    pieces && n(pieces, "piesă", "piese"),
    equipment && n(equipment, "echipament", "echipamente"),
    drafts && n(drafts, "ciornă", "ciorne"),
    sent && n(sent, "cerere trimisă", "cereri trimise"),
    prices && n(prices, "preț", "prețuri"),
  ].filter(Boolean).join(" · ");
}

/** A folded piece in one line. */
export function pieceLine(p: BoardPiece, ticked: number): string {
  const ok = p.prices.filter((x) => x.confirmed);
  return (
    [
      ok.length ? `${ok[0]!.text} de la ${ok[0]!.provider}${ok.length > 1 ? ` și încă ${ok.length - 1}` : ""}` : null,
      p.requests.length ? `${p.requests.length} în lucru` : null,
      !ok.length && p.options.length ? `${p.options.length} de ales` : null,
      ticked ? n(ticked, "bifat", "bifați") : null,
    ].filter(Boolean).join(" · ") || "Niciun furnizor încă"
  );
}
