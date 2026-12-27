import { createContext, type ReactNode } from "react";
import type { AskScope } from "@agent-vali/core/ask_scope";
import type { ToolPartState } from "../use-chat";
import type { ClarifyData, RangeData, SiteProductsData, TodayData, WebResultsData } from "./data";

/** A ticked supplier: from the list, for a piece, or found on the web (for the piece it was searched for). */
export type SupplierPick = { providerId: string; itemId: string } | { resultId: string };
export type PrepareResult = { made: number; completed: number; /** Names: their request had left, so nothing changed. */ sent: string[] };

/** A request under its supplier (convex/requestPicks.ts draftsForDeal). */
export type DraftView = {
  id: string;
  dealId: string;
  providerId: string;
  provider: string;
  website: string | null;
  email: string | null;
  status: string;
  channel: string;
  channelText: string;
  to: string | null;
  subject: string | null;
  /** The email, message or what to say on the phone. Null once it left, or when it's asked on the supplier's site. */
  text: string | null;
  translating: boolean;
  problem: string | null;
  /** Closed with prices from the supplier's site. */
  viaSite?: boolean;
  itemIds: string[];
};

/** As typed: "12,50". */
export type SitePrice = { unitPrice: string; currency: "RON" | "EUR"; vatIncluded: boolean; /** The page it was seen on, when the user gave it. */ productUrl?: string };

/**
 * What the host app lets the supplier cards do. The web app's chat gives all
 * of it (Convex mutations, a live query, the requests preview); a host that
 * gives nothing (the extension) shows the same cards read only, and the user
 * asks the assistant instead.
 *
 * `useWebResults` is a hook: the host passes the same function for the life of
 * the tree, so it is called on every render of the card, in the same order.
 */
export type CardActions = {
  /** Opens the deal's price requests: every draft's text, edit, send. */
  preview?: (dealId: string) => void;
  /** The ticked suppliers' draft requests, one per supplier (never sends). Throws the reason when nothing was made. */
  prepare?: (dealId: string, picks: SupplierPick[]) => Promise<PrepareResult>;
  /** The opportunity's requests, live; undefined until loaded. A hook, like useWebResults. */
  useDrafts?: (dealId: string) => DraftView[] | undefined;
  /** Live results while searches run; undefined until loaded (the card shows the tool's snapshot). */
  useWebResults?: (dealId: string, itemIds: string[]) => WebResultsData | undefined;
  /** One piece of a request, searched on its supplier's site (with the user's words, when given). `careful`: Claude reads the pages the rules can't. */
  searchSite?: (rfqId: string, needItemId: string, query?: string, careful?: boolean) => Promise<void>;
  /** "Folosește produsul": a found product onto the request, its price as a proposed quote. */
  pickProduct?: (rfqId: string, needItemId: string, code: string) => Promise<void>;
  /** "Site" requests: the price the user read on the site, confirmed at once. */
  typeSitePrice?: (dealId: string, providerId: string, needItemId: string, price: SitePrice) => Promise<void>;
  /** "+ Preț": the form to type a price for a piece, the supplier filled in when given. */
  typePrice?: (dealId: string, piece: { id: string; name: string }, supplier?: { id: string; name: string }) => void;
  /** "Cere pe email": the piece goes to an email draft to the same supplier (never sends). */
  askByEmail?: (rfqId: string, needItemIds: string[]) => Promise<void>;
  /** "Nu are piesa", or taken back. */
  setNotOnSite?: (rfqId: string, needItemId: string, missing: boolean) => Promise<void>;
  /** Live catalog results; undefined until loaded. A hook, like useWebResults. */
  useSiteProducts?: (rfqId: string) => SiteProductsData | undefined;
  /** A detail a supplier asked for, filled in by the user (null empties it). */
  answerDetail?: (clarificationId: string, questionId: string, answer: string | null) => Promise<void>;
  /** The offer request's draft, when no detail is missing (never sends). */
  prepareOffer?: (clarificationId: string) => Promise<void>;
  /** The deal's details, live. A hook, like useWebResults. */
  useDetails?: (dealId: string) => ClarifyData | undefined;
  /** All of a deal's pieces and requests, to edit. */
  editNeed?: (dealId: string) => void;
  /**
   * Azi, live: the same shape getToday returns (to-dos without the automatic ones of
   * the opportunities in `work`, and `work`). Undefined until loaded or when it can't
   * be read: the card keeps the tool's snapshot. A hook, like useWebResults.
   */
  useToday?: () => TodayData | undefined;
  /**
   * The Monday–Sunday week of `monday` (listTodos' shape: days and to-dos, open and done), live.
   * Null skips the query. Undefined while loading, null when it can't be read. A hook, like useWebResults.
   */
  useDayTodos?: (monday: string | null) => RangeData | null | undefined;
  /** Ticks a to-do off (or back). */
  setTodoDone?: (todoId: string, done: boolean) => Promise<void>;
  /** Whether a result has a card: this package's, or one of the host's panels (`render`). The rest are steps, not shown. Pure: called outside render. */
  hasCard?: (tool: string, data: unknown) => boolean;
  /** The host's own panel for a tool's result, or `card` (this package's) with something around it. */
  render?: (tool: string, data: unknown, card: ReactNode) => ReactNode;
  /** In the confirmations' popup: what the change will make, drawn from the tool's `preview`. */
  confirmPreview?: (preview: unknown) => ReactNode;
  /** Under an answer: what its finished steps made, as it was then. Null when there is nothing to see. */
  stepPreviews?: (parts: ToolPartState[]) => ReactNode;
  /**
   * "Anulează" on a done change's line: what undoes it, or null when it can't be undone from
   * the chat. Only changes that ran without a popup (the stars) offer one. Pure: called in render.
   */
  undo?: (tool: string, data: unknown) => (() => Promise<void>) | null;
  /** Puts a question to the assistant, as if typed. `scope`: exactly what the button is about (docs/card-scope-plan.md). */
  ask?: (text: string, scope: AskScope) => void;
  /** The assistant is answering: a question can't go now, so the buttons that ask wait. */
  asking?: boolean;
};

export const CardActionsContext = createContext<CardActions>({});
