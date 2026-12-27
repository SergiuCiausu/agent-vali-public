/**
 * listafirme info-v3 client for Convex actions — CONTACTS ONLY.
 *
 * info-v3 bills per requested field. Identity / county / CAEN / VAT come free
 * from ANAF and employees / revenue / profit from MFP, so from Convex we only
 * ever ask for the two things nobody else has: Administrators + Website.
 *
 * Shares the `providerCache` entry (`listafirme` / `info:<cui>`) with the Node
 * client in src/providers/listafirme.ts, including its `_fetched` marker, so a
 * field paid for on either side is never bought twice within the TTL.
 *
 * Needs LISTAFIRME_API_KEY as a Convex env var:  npx convex env set LISTAFIRME_API_KEY …
 */
import { internalMutation, type ActionCtx } from "../_readOnly";
import { fieldsToBuy } from "../../packages/prospect/core/website";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import { assertBudget, recordSpend } from "./_spendGuard";

const INFO_URL = "https://listafirme.ro/api/info-v3.asp";
const INFO_CACHE_TTL_MS = 7 * 24 * 3600 * 1000;
const MAX_RETRIES = 3;

export const CONTACT_FIELDS = ["Administrators", "Website"] as const;

export interface ListafirmeAdmin { Name?: string; Position?: string; Active?: boolean }
export interface ListafirmeInfo {
  _fetched?: string[];
  TaxCode?: string | number;
  Website?: string;
  Administrators?: ListafirmeAdmin[];
  cost?: string;
  [k: string]: unknown;
}

export interface ContactsResult {
  info: ListafirmeInfo;
  /** Credits charged by this call (0 on a cache hit). */
  cost: number;
  cached: boolean;
  admins: Array<{ full_name: string; role: string }>;
  website: string | null;
}

export function hasListafirmeKey(): boolean {
  const k = process.env.LISTAFIRME_API_KEY;
  return !!k && k.length > 8;
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

function summarize(info: ListafirmeInfo, cost: number, cached: boolean): ContactsResult {
  const admins = (info.Administrators ?? [])
    .filter(a => a.Active !== false && !!a.Name)
    .map(a => ({ full_name: String(a.Name).trim(), role: String(a.Position ?? "Administrator").trim() }));
  return { info, cost, cached, admins, website: info.Website?.trim() || null };
}

/** Fetch Administrators + Website for one CUI (cache first). Debits credits on a paid call. */
export async function fetchListafirmeContacts(
  ctx: ActionCtx,
  cui: string,
  runId: string,
  leadId: string | null = null,
): Promise<ContactsResult> {
  const key = process.env.LISTAFIRME_API_KEY;
  if (!key) throw new Error("LISTAFIRME_API_KEY nu este setată pe acest deployment Convex (npx convex env set LISTAFIRME_API_KEY …).");

  const cacheKey = `info:${cui}`;
  const row = await ctx.runQuery(internal.prospect.providerCache.getInternal, { provider: "listafirme", key: cacheKey });
  const cached = row && Date.now() - row.fetchedAt <= INFO_CACHE_TTL_MS ? (row.value as ListafirmeInfo) : null;
  const have = new Set(cached?._fetched ?? Object.keys(cached ?? {}));
  // Don't pay for a website the lead already has (or that a person removed).
  const known = await ctx.runQuery(internal.prospect.leadWebsite.isKnownInternal, { cui, leadId });
  const missing = fieldsToBuy(CONTACT_FIELDS, known).filter(f => !have.has(f));
  if (cached && missing.length === 0) return summarize(cached, 0, true);

  await assertBudget(ctx, "listafirme", 1);
  const data: Record<string, string> = { TaxCode: cui };
  for (const f of missing) data[f] = "";
  const body = new URLSearchParams({ key, data: JSON.stringify(data) }).toString();

  let json: ListafirmeInfo & { errorCode?: string; error?: string } | null = null;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const resp = await fetch(INFO_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!resp.ok) throw new Error(`listafirme info-v3 HTTP ${resp.status}`);
    const j = (await resp.json()) as ListafirmeInfo & { errorCode?: string; error?: string };
    if (j.errorCode === "API_BUSY_RETRY" && attempt < MAX_RETRIES) { await sleep(500 * 2 ** (attempt - 1)); continue; }
    if (j.errorCode) throw new Error(`listafirme ${j.errorCode}: ${j.error ?? "fără detalii"}`);
    json = j;
    break;
  }
  if (!json) throw new Error("listafirme info-v3: încercările s-au epuizat");

  const merged: ListafirmeInfo = {
    ...(cached ?? {}),
    ...json,
    TaxCode: json.TaxCode ?? cached?.TaxCode ?? cui,
    _fetched: [...new Set([...have, ...missing])],
  };
  await ctx.runMutation(internal.prospect.providerCache.setInternal, { provider: "listafirme", key: cacheKey, value: merged });

  const cost = Number(json.cost ?? "0") || 0;
  await recordSpend(ctx, "listafirme", cost);
  if (cost > 0) {
    const day = new Date().toISOString().slice(0, 10);
    await ctx.runMutation(internal.prospect.listafirme.debitOnce, {
      amount: cost,
      idempotencyKey: `listafirme:info:${cui}:${[...missing].sort().join(",")}:${day}`,
      runId,
      leadId,
    });
  }
  return summarize(merged, cost, false);
}

/** Append a listafirme debit to the global credits ledger unless this key was already charged. */
export const debitOnce = internalMutation({
  args: { amount: v.number(), idempotencyKey: v.string(), runId: v.string(), leadId: v.union(v.string(), v.null()) },
  handler: async (ctx, { amount, idempotencyKey, runId, leadId }) => {
    const recs = await ctx.db
      .query("ledgerRecords")
      .withIndex("by_entity", q => q.eq("entityType", "global").eq("entityId", "credits").eq("ledgerKind", "credits"))
      .collect();
    if (recs.some(r => (r.payload as { idempotency_key?: string } | null)?.idempotency_key === idempotencyKey)) return false;
    await ctx.runMutation(internal.prospect.ledger.appendRecordInternal, {
      ulid: `cr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
      entityType: "global",
      entityId: "credits",
      ledgerKind: "credits",
      ts: new Date().toISOString(),
      actor: "system",
      runId,
      source: "listafirme",
      payload: {
        type: "debit",
        amount,
        provider: "listafirme",
        operation: "email_enrich",
        lead_id: leadId,
        contact_id: null,
        idempotency_key: idempotencyKey,
      },
    });
    return true;
  },
});
