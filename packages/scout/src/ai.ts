/**
 * The two AI steps the scout can use, as interfaces so the rest stays pure
 * and testable: reading a product page that has no structured data, and a
 * web search restricted to one supplier's domain. claude.ts implements both.
 */
import type { Availability } from "./extract.ts";

export type AiProduct = {
  isProductPage: boolean;
  title: string | null;
  price: number | null;
  currency: string | null;
  vatIncluded: boolean | null;
  availability: Availability;
  sku: string | null;
  brand: string | null;
  /** "rolă 100 m", "set 10 buc"… as written on the page. */
  packText: string | null;
  /** Delivery time in calendar days (upper bound), when the page says. */
  leadTimeDays?: number | null;
  leadTimeText?: string | null;
};

export interface PageReader {
  readProduct(input: { url: string; html: string; query: string }): Promise<AiProduct | null>;
}

export type SearchHit = { url: string; title: string | null };

export interface DomainSearcher {
  search(input: { domain: string; query: string }): Promise<SearchHit[]>;
}

export type JudgeCandidate = { id: string; title: string | null; sku: string | null; brand: string | null; url: string };
export type Judgement = { id: string; sameProduct: "yes" | "equivalent" | "no"; why: string };

/** Borderline matches for one piece, decided in one call (web-scout-plan.md §2 "Matching"). */
export interface MatchJudge {
  judge(input: {
    piece: { description: string; brand: string | null; specs: string | null };
    candidates: JudgeCandidate[];
  }): Promise<Judgement[]>;
}

export type AiUsage = {
  purpose: "read_page" | "web_search" | "judge_match" | "translate" | "plan_queries" | "pick_suppliers" | "google_search"; inputTokens: number; outputTokens: number; cacheReadTokens: number; searches: number; ok: boolean };
