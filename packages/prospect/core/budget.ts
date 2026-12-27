/**
 * Daily spend caps (pipeline-50-plan.md, #47). Pure: the Convex side
 * (convex/spend.ts) records what each paid call cost and asks this module
 * whether the next call fits. Dependency-free so the UI can
 * import it.
 *
 * Money is in USD, listafirme in its own credits. The total cap counts the
 * USD providers only, since listafirme credits have no fixed dollar price.
 */

import { costUsd } from "./models";
import { usd as usdText } from "./ro_format";

export const SPEND_PROVIDERS = ["claude", "serper", "listafirme"] as const;
export type SpendProvider = (typeof SPEND_PROVIDERS)[number];

export interface Budgets {
  claude_usd: number;
  serper_usd: number;
  listafirme_credits: number;
  total_usd: number;
}

/** Decision 3 in pipeline-50-plan.md. */
export const DEFAULT_BUDGETS: Budgets = { claude_usd: 5, serper_usd: 2, listafirme_credits: 20, total_usd: 10 };

/** Spent today: USD per provider, and listafirme credits. */
export interface SpentToday {
  claude: number;
  serper: number;
  listafirme: number;
}

export const ZERO_SPENT: SpentToday = { claude: 0, serper: 0, listafirme: 0 };

export const PROVIDER_LABELS: Record<SpendProvider, string> = { claude: "Claude", serper: "Serper", listafirme: "listafirme" };

/** Cost of one Claude call, from the list prices in models.ts. Unknown models are priced like Sonnet, so a cap errs on the safe side. */
export function llmCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  return costUsd(model, inputTokens, outputTokens);
}

/** Serper's paid packs are about $1 per 1,000 queries; its free signup pool is counted the same, so the cap holds either way. */
export const SERPER_USD_PER_QUERY = 0.001;

/** Merge stored budgets over the defaults; anything missing or not a non-negative number keeps its default. */
export function budgetsFrom(raw: unknown): Budgets {
  const out = { ...DEFAULT_BUDGETS };
  const r = (raw ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(out) as Array<keyof Budgets>) {
    const v = r[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
  }
  return out;
}

const usd = (n: number) => usdText(n);

/**
 * Why a call to `provider` that may cost `estimate` must not run today, or null.
 * A cap of 0 means "never". A call is refused once the spend has reached the
 * cap, or would pass it with the estimate.
 */
const over = (used: number, estimate: number, cap: number) => used >= cap || used + estimate > cap;

export function budgetBlock(spent: SpentToday, budgets: Budgets, provider: SpendProvider, estimate = 0): string | null {
  if (provider === "listafirme") {
    const cap = budgets.listafirme_credits;
    if (over(spent.listafirme, estimate, cap)) {
      return `Bugetul zilnic pentru listafirme (${cap} credite) a fost atins: ${spent.listafirme} credite folosite azi.`;
    }
    return null;
  }
  const cap = provider === "claude" ? budgets.claude_usd : budgets.serper_usd;
  const own = spent[provider];
  if (over(own, estimate, cap)) {
    return `Bugetul zilnic pentru ${PROVIDER_LABELS[provider]} (${usd(cap)}) a fost atins: ${usd(own)} cheltuiți azi.`;
  }
  const total = spent.claude + spent.serper;
  if (over(total, estimate, budgets.total_usd)) {
    return `Bugetul zilnic total (${usd(budgets.total_usd)}) a fost atins: ${usd(total)} cheltuiți azi.`;
  }
  return null;
}

/** How full each cap is today, 0..1+, for the Costs card. */
export function budgetUse(spent: SpentToday, budgets: Budgets) {
  const frac = (a: number, cap: number) => (cap > 0 ? a / cap : a > 0 ? Infinity : 0);
  return {
    claude: frac(spent.claude, budgets.claude_usd),
    serper: frac(spent.serper, budgets.serper_usd),
    listafirme: frac(spent.listafirme, budgets.listafirme_credits),
    total: frac(spent.claude + spent.serper, budgets.total_usd),
  };
}

export const BUDGET_OVERRIDE_HINT = "Ca să continuați azi, apăsați „Permite depășirea azi” pe pagina Credite, apoi rulați din nou.";

/**
 * The cap this spend took from under to at-or-over, if any (notifications-plan.md,
 * `budget_reached`): the provider's own first, then the dollar total. Once a day
 * per cap, since `before` is already over on every later spend. A cap of 0 isn't
 * a cap anyone reaches by spending.
 */
export function capCrossed(before: SpentToday, provider: SpendProvider, amount: number, budgets: Budgets): { cap: SpendProvider | "total"; spent: number; limit: number } | null {
  const after: SpentToday = { ...before, [provider]: before[provider] + amount };
  const crossed = (b: number, a: number, limit: number) => limit > 0 && b < limit && a >= limit;
  const own = provider === "listafirme" ? budgets.listafirme_credits : provider === "claude" ? budgets.claude_usd : budgets.serper_usd;
  if (crossed(before[provider], after[provider], own)) return { cap: provider, spent: after[provider], limit: own };
  if (provider !== "listafirme") {
    const b = before.claude + before.serper;
    const a = after.claude + after.serper;
    if (crossed(b, a, budgets.total_usd)) return { cap: "total", spent: a, limit: budgets.total_usd };
  }
  return null;
}
