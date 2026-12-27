/**
 * Shapes of the supplier and quote tools (findProviders, getProvider,
 * compareQuotes), as apps/web/src/lib/ai builds them. Structural copies; the
 * `is*` guards send a changed shape to AutoCard instead of a broken card.
 */

import type { ProductPage } from "@agent-vali/core";
export type ProviderListRow = {
  id: string;
  name: string;
  categories: string[];
  brands: string[];
  website: string | null;
  emails: string[];
  phones: string[];
  channel: string;
};

export type ProviderDetail = {
  id: string;
  name: string;
  categories: string[];
  brands: string[];
  website: string | null;
  emails: string[];
  phones: string[];
  whatsapp: string | null;
  channelLabel: string;
  contactPerson: string | null;
  rating: number | null;
  active: boolean;
  stats: { rfqs: number; replies: number; avgReplyHours: number | null; wins: number };
  recent: Array<{ id: string; dealId: string; dealName: string; client: string | null; status: string; channel: string; sentText: string | null }>;
};

export type CompareOption = {
  key: string;
  title: string;
  best: boolean;
  also: string[];
  totalText: string;
  delivery: string | null;
  lead: string;
  suppliers: string[];
  reasons: string[];
};

export type CompareData = {
  ratesDay: string | null;
  missing: string[];
  options: CompareOption[];
  /** `page`: the product's, on the supplier's site; missing without one and on older cards. */
  pieces: Array<{ piece: string; rows: Array<{ supplier?: string; total?: string | null; superseded?: boolean; page?: ProductPage | null }> }>;
  offer: { id: string; number: string; status: string; net: string; gross: string } | null;
};

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strs = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === "string");

export const isProviderList = (v: unknown): v is { providers: ProviderListRow[] } =>
  obj(v) && Array.isArray(v.providers) && v.providers.every((p) => obj(p) && typeof p.name === "string" && typeof p.id === "string" && strs(p.emails) && strs(p.categories));

export const isProviderDetail = (v: unknown): v is ProviderDetail =>
  obj(v) && typeof v.name === "string" && typeof v.channelLabel === "string" && Array.isArray(v.recent) && obj(v.stats);

export const isCompare = (v: unknown): v is CompareData =>
  obj(v) && Array.isArray(v.options) && Array.isArray(v.missing) && v.options.every((o) => obj(o) && typeof o.title === "string" && typeof o.totalText === "string" && strs(o.suppliers));
