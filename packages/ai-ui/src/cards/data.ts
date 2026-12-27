/**
 * The shapes the read tools return (the Convex queries behind them, already
 * formatted on the server). Structural copies so this package doesn't import
 * Convex; `is*` guards let a card fall back to AutoCard if a shape changes.
 */
import type { ProductPage } from "@agent-vali/core";
import type { StatusTone } from "@agent-vali/ui";

export type TodoRow = {
  id: string;
  title: string;
  status: "open" | "done" | "skipped";
  dueDate: string;
  dueTime: string | null;
  dueText: string;
  overdueDays: number;
  actionLabel: string;
  dealId: string | null;
  dealName: string | null;
  client: string | null;
};

export type StripDay = { day: string; weekday: string; dayNum: number; label: string; count: number; holiday: string | null; isToday: boolean };

/** One opportunity on Azi with what waits on it (docs/azi-plan.md). */
export type TodayWorkRow = { dealId: string; name: string; client: string | null; lines: string[]; waitingText: string; lateTodo: string | null };
export type TodayWork = { new: TodayWorkRow[]; send: TodayWorkRow[]; check: TodayWorkRow[]; wait: TodayWorkRow[]; more: number };
export type TodayData = { today: string; todayLabel: string; overdue: TodoRow[]; todayItems: TodoRow[]; doneToday: number; strip: StripDay[]; work?: TodayWork };

export type RangeData = {
  today: string;
  title: string;
  days: Array<{ day: string; dayNum: number; label: string; short: string; inMonth: boolean; isToday: boolean; holiday: string | null }>;
  todos: TodoRow[];
};

export type DealCard = {
  id: string;
  name: string;
  client: string | null;
  stage: string;
  position: number | null;
  total: number | null;
  status: { label: string; tone: StatusTone };
  amountText: string | null;
  closingDateText: string | null;
  stageEnteredText: string;
  /** Only in findDeals' list: pieces and equipment identified. */
  itemCount?: number;
  itemsText?: string;
};

export type DealDetail = DealCard & {
  contact: string | null;
  owner: string;
  needText: string | null;
  removed: boolean;
  lost: boolean;
  steps: Array<{ name: string; state: "done" | "current" | "todo" }>;
};

export type Lead = {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  status: string | null;
  source: string | null;
  owner: string;
  modifiedText: string | null;
  description?: string | null;
};

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export const isToday = (v: unknown): v is TodayData => obj(v) && Array.isArray(v.overdue) && Array.isArray(v.todayItems) && Array.isArray(v.strip);
export const isRange = (v: unknown): v is RangeData => obj(v) && Array.isArray(v.days) && Array.isArray(v.todos);
export const isDealList = (v: unknown): v is { total: number; deals: DealCard[] } => obj(v) && Array.isArray(v.deals);
export const isDeal = (v: unknown): v is DealDetail => obj(v) && typeof v.name === "string" && Array.isArray(v.steps);
export const isLeadList = (v: unknown): v is { leads: Lead[]; more: boolean } => obj(v) && Array.isArray(v.leads);
export const isLead = (v: unknown): v is Lead => obj(v) && typeof v.name === "string" && "owner" in v;

// ---------------------------------------------------------------- suppliers

/** matchProvidersForDeal: per piece, who in the provider list fits and who is already asked. */
export type ProviderMatch = {
  providerId: string;
  name: string;
  reasons: string[];
  channel: string;
  hasEmail: boolean;
  /** Missing on cards saved before they were shown. */
  website?: string | null;
  email?: string | null;
  requested: string | null;
  /** Missing on cards saved before the history was added. */
  rating?: number | null;
  historyText?: string;
  /** Asked on its website: its prices are looked up there. Missing on older cards. */
  site?: boolean;
  /** Sells this kind of item (match), only the other kind (other: a fallback), or not known. Missing on older cards. */
  fit?: "match" | "other" | "unknown";
};
export type MatchItemRow = {
  id: string;
  description: string;
  kind: "piece" | "equipment";
  requested: Array<{ providerId: string; provider: string; status: string; channel: string }>;
  matches: ProviderMatch[];
};
export type MatchData = { dealId: string; deal: string; items: MatchItemRow[]; uncovered: Array<{ id: string; description: string }>; locked: boolean; /** Pieces on the opportunity, when only some are shown. */ total?: number; /** Groups that may be one equipment or separate products: asked before any request. */ unsure?: Array<{ name: string; why: string; itemIds: string[]; items: string[] }> };


/** getWebSearchResults: per piece, its last web search and the suppliers it kept. */
export type WebFind = {
  id: string;
  name: string;
  website: string;
  host: string;
  country: string;
  city: string | null;
  type: string;
  why: string;
  verified: boolean;
  emails: string[];
  phones: string[];
  brands: string[];
  existing: string | null;
  providerId: string | null;
  inRequests: boolean;
  /** Asked on its website. This and the price the search read there are missing on older cards. */
  site?: boolean;
  price?: { text: string; url: string } | null;
  priceHidden?: string | null;
  /** The product's page, or its category, on the supplier's site. Missing on older cards. */
  page?: ProductPage | null;
};
export type WebSearchState = {
  id: string;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  countriesDone: number;
  countries: number;
  position: number | null;
  error: string | null;
  when: string;
};
export type WebItemRow = { needItemId: string; item: string; kind: "piece" | "equipment"; search: WebSearchState | null; results: WebFind[]; more: number };
export type WebResultsData = { dealId: string; canAct: boolean; items: WebItemRow[]; /** Pieces on the opportunity, when only some are shown. */ total?: number };

export const isMatch = (v: unknown): v is MatchData => obj(v) && typeof v.dealId === "string" && Array.isArray(v.items) && Array.isArray(v.uncovered) && "locked" in v;
export const isWebResults = (v: unknown): v is WebResultsData => obj(v) && typeof v.dealId === "string" && Array.isArray(v.items) && "canAct" in v;

/** getOfferProgress: each supplier asked, piece by piece, and the next step. */
export type ProgressCell = { itemId: string; state: "draft" | "waiting" | "late" | "to_check" | "priced" | "declined" | "details"; text: string };
export type ProgressSupplier = {
  rfqId: string;
  providerId: string;
  provider: string;
  channel: string;
  state: "site" | "draft" | "failed" | "waiting" | "late" | "to_check" | "partial" | "done" | "declined" | "needs_details" | "offer_to_send";
  stateText: string;
  next: "send" | "resend" | "remind" | "call" | "whatsapp" | "check_site" | "review" | "wait" | "none" | "fill_details" | "send_offer_request";
  nextText: string;
  sentText: string | null;
  deadlineText: string | null;
  cells: ProgressCell[];
};
export type OfferProgressData = {
  dealId: string;
  deal: string;
  items: Array<{ id: string; description: string; kind: "piece" | "equipment" }>;
  suppliers: ProgressSupplier[];
  summary: { asked: number; done: number; waiting: number; late: number; toCheck: number; pricedItems: number; items: number };
  allIn: boolean;
  canCompare: boolean;
  /** Requests shown first. */
  focus?: string[];
};
export const isOfferProgress = (v: unknown): v is OfferProgressData =>
  obj(v) && typeof v.dealId === "string" && Array.isArray(v.suppliers) && Array.isArray(v.items) && obj(v.summary) && "allIn" in v;

// ---------------------------------------------------------------- equipment loop

/** getClarifications: per supplier asked about equipment, where the loop stands (convex/clarify.ts forDeal). */
export type ClarifyQuestionRow = {
  id: string;
  text: string;
  round: number;
  answer: string | null;
  asked: boolean;
  needItemId: string | null;
  answerSource: "need" | "user" | "client" | "other" | null;
  /** An answer the app proposes, until the user confirms it. */
  suggestion: { text: string; source: "need" | "other" } | null;
};
export type ClarifyRow = {
  id: string;
  rfqId?: string;
  provider: string;
  products: Array<{ id: string; name: string; kind: "piece" | "equipment" }>;
  /** Details without a confirmed answer. */
  missing: number;
  round: number;
  maxRounds: number;
  status: "awaiting_supplier" | "awaiting_client" | "to_supplier" | "closed";
  statusText: string;
  questions: ClarifyQuestionRow[];
  clientDueText: string | null;
  clientLate: boolean;
  supplierMail: { purpose: "answers" | "price"; subject: string; body: string; status: string; error: string | null } | null;
};
export type ClarifyData = {
  dealId: string;
  deal: string;
  client: string;
  canAct: boolean;
  clarifications: ClarifyRow[];
  clientEmail: { id: string; to: string | null; subject: string; body: string; status: string; sentText: string | null } | null;
  open: number;
  /** Clarifications or requests shown first, the others folded. */
  focus?: string[];
};
export const isClarify = (v: unknown): v is ClarifyData => obj(v) && typeof v.dealId === "string" && Array.isArray(v.clarifications) && v.clarifications.every((c) => obj(c) && Array.isArray(c.products)) && "clientEmail" in v;

/** getSiteProducts (convex/siteSearch.ts): a request's pieces searched in its supplier's catalog. */
export type SiteProduct = { code: string; title: string; url: string; priceText: string | null; stockText: string | null; sizesMatch: boolean | null; check?: string | null; priceFrom?: "account" | "public" | null; picked: boolean };
export type SitePiece = {
  needItemId: string;
  item: string;
  /** "Site" requests: marked "Nu are piesa"; has a confirmed price. Missing on older cards. */
  missing?: boolean;
  priced?: boolean;
  /** "Site" requests: where the price of the piece is. */
  price?: { state: string; text: string; priceText: string | null } | null;
  picked: { title: string | null; url: string; code: string | null; /** Missing on older cards. */ page?: ProductPage | null } | null;
  search: {
    id: string;
    status: "queued" | "running" | "done" | "failed";
    query: string | null;
    searched: string[];
    found: number;
    note: string | null;
    error: string | null;
    /** Claude read the pages too. */
    careful?: boolean;
    whenText?: string | null;
    results: SiteProduct[];
  } | null;
};
export type SiteProductsData = { dealId: string; rfqId: string; providerId: string; provider: string; catalog: string | null; /** The site to search: the catalog's name or its address. Missing on older cards. */ site?: string | null; editable: boolean; /** A "Site" request: the prices are looked up here, nothing is sent. */ onSite?: boolean; hasEmail?: boolean; pieces: SitePiece[]; /** Pieces on the request, when only some are shown. */ total?: number };
export const isSiteProducts = (v: unknown): v is SiteProductsData => obj(v) && typeof v.rfqId === "string" && Array.isArray(v.pieces) && v.pieces.every((p) => obj(p) && typeof p.item === "string" && "search" in p);
