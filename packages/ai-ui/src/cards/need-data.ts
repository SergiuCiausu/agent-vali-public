/**
 * Shapes of the need and supplier-search tools (apps/web/src/lib/ai/tools/
 * needs.ts, suppliers.ts). Structural copies; a changed shape goes to AutoCard.
 */

import type { ProductPage } from "@agent-vali/core";
export type NeedItemView = { id: string; kind: "piece" | "equipment"; kindText: string; description: string; qty: number | null; unit: string | null; components: string[] };

export type NeedRequestView = {
  id: string;
  provider: { id: string; name: string; preferredChannel: string };
  channel: string;
  channelText: string;
  status: string;
  to: string | null;
  itemNames: string[];
  /** The start of the text, as it will leave. Missing on older cards. */
  bodyPreview?: string | null;
  sentText: string | null;
  error: string | null;
  /** Missing on cards saved before the details came first. */
  ask?: "details" | "price";
  /** The supplier's catalog that can be searched from the app ("ShopB"). */
  catalog?: string | null;
  /** Closed by itself, with prices from the supplier's site. */
  viaSite?: boolean;
  /** `price`: on a "Site" request, where the price of the piece is. Missing on older cards. */
  pieces?: Array<{ needItemId: string; name: string; price?: { state: string; text: string; priceText: string | null } | null; /** The product found on the supplier's site for it. */ found?: { title: string | null; url: string; page?: ProductPage | null } | null }>;
};

/** A "Site" request isn't sent: it is a price to look up. Null = the usual text of the status. */
export function siteStatus(r: { channel: string; status: string; viaSite?: boolean }): string | null {
  if (r.channel !== "web") return null;
  if (r.status === "draft" || r.status === "failed") return "De căutat pe site";
  return r.viaSite ? (r.status === "declined" ? "Nu are piesele" : "Preț luat de pe site") : null;
}

/** A detail the client has to give before requests go to suppliers (docs/details-before-requests-plan.md). */
export type NeedDetailView = {
  id: string;
  needItemId: string | null;
  /** The piece it's about; null = the whole need. */
  item: string | null;
  text: string;
  status: "open" | "answered" | "waived" | string;
  answer: string | null;
  answerSource?: string | null;
  /** When the client email with it left. */
  askedClient?: string | null;
};

export type DealNeed = {
  dealId: string;
  /** Null: a CRM stage the app doesn't know. */
  stage: string | null;
  locked: boolean;
  sentCount: number;
  split: { status: string; questions: string[]; excluded: string[]; error: string | null } | null;
  items: NeedItemView[];
  requests: NeedRequestView[];
  uncovered: Array<{ id: string; description: string; kind: string }>;
  /** Missing before any request; older outputs don't have it. */
  details?: NeedDetailView[];
  /** Whole equipment or only the products? The user chooses first (docs/item-scope-plan.md). */
  unsure?: Array<{ name: string; why: string; itemIds: string[]; items: string[] }>;
  /** Requests the card is about: shown first, the rest folded. */
  focus?: string[];
};

export type SearchBatchView = { total: number; skipped: number; queued: number; running: number; done: number; failed: number; cancelled: number; found: number; costUsd: number; scopeText: string; startedText: string };

export type DealSearchView = {
  dealId: string;
  parallel: number;
  batch: SearchBatchView | null;
  items: Array<{ needItemId: string; description: string; search: { status: string; statusText: string; kept: number; position: number | null; when: string } | null }>;
};

export type ItemSearchView = {
  dealId: string;
  needItemId: string;
  description: string;
  statusText: string;
  status: string;
  startedText: string;
  countries: Array<{ name: string; status: string; kept: number }>;
  results: Array<{ resultId: string; name: string; website: string | null; countryName: string; verified: boolean; emails: string[]; existing: string | null; inRequests: boolean; why: string | null }>;
};

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export const isDealNeed = (v: unknown): v is DealNeed =>
  obj(v) &&
  typeof v.dealId === "string" &&
  Array.isArray(v.items) &&
  Array.isArray(v.requests) &&
  v.items.every((i) => obj(i) && typeof i.description === "string" && (i.kind === "piece" || i.kind === "equipment")) &&
  v.requests.every((r) => obj(r) && obj(r.provider) && typeof r.channelText === "string");

export const isDealSearch = (v: unknown): v is DealSearchView =>
  obj(v) && typeof v.dealId === "string" && typeof v.parallel === "number" && Array.isArray(v.items);

export const isItemSearch = (v: unknown): v is ItemSearchView =>
  obj(v) && typeof v.needItemId === "string" && typeof v.statusText === "string" && Array.isArray(v.results) && Array.isArray(v.countries);
