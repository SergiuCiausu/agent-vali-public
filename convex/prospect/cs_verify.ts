/**
 * Email verification. Paid checks run only from convex/outreachContact.ts, when a
 * lead moves to email outreach. Discovery and enrich use the free MX lookup alone.
 *
 * Convex actions can't open raw SMTP connections, so verification goes over HTTP:
 *   1. REACHER_URL (+ optional REACHER_TOKEN): self-hosted Reacher
 *      (github.com/reacherhq/check-if-email-exists) on a VPS with outbound
 *      port 25 open. Free apart from the VPS.
 *   2. HUNTER_API_KEY: Hunter's email-verifier endpoint (small free tier).
 *   3. Neither: DNS-over-HTTPS MX lookup only. That proves the domain takes
 *      mail, not that the mailbox exists, so the status stays "unverified".
 *
 * Results are cached in `providerCache` (provider "email_verify") for 30 days.
 */
import type { ActionCtx } from "../_readOnly";
import { api, internal } from "../_generated/api";
import { meterFor } from "./cs_meter";

export type VerifyStatus = "verified" | "unverified_catchall" | "unverified" | "invalid";

export interface VerifyResult {
  status: VerifyStatus;
  catchAll: boolean;
  via: "reacher" | "hunter" | "mx" | "cache";
}

const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;
const TIMEOUT_MS = 45_000; // SMTP probes are slow

export function hasMailboxVerifier(): boolean {
  return !!process.env.REACHER_URL || !!process.env.HUNTER_API_KEY;
}

async function getJson(url: string, init: RequestInit = {}): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const resp = await fetch(url, { ...init, signal: ctrl.signal });
    if (!resp.ok) throw new Error(`${resp.status} ${resp.statusText}`);
    return await resp.json();
  } finally {
    clearTimeout(timer);
  }
}

async function viaReacher(email: string): Promise<VerifyResult> {
  const base = process.env.REACHER_URL!.replace(/\/$/, "");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.REACHER_TOKEN) headers.Authorization = process.env.REACHER_TOKEN;
  const json = (await getJson(`${base}/v0/check_email`, {
    method: "POST",
    headers,
    body: JSON.stringify({ to_email: email }),
  })) as { is_reachable?: string; smtp?: { is_catch_all?: boolean; is_deliverable?: boolean } };
  const catchAll = json.smtp?.is_catch_all === true;
  const r = json.is_reachable;
  const status: VerifyStatus =
    r === "invalid" ? "invalid"
    : catchAll ? "unverified_catchall"
    : r === "safe" ? "verified"
    : "unverified";
  return { status, catchAll, via: "reacher" };
}

async function viaHunter(email: string): Promise<VerifyResult> {
  const url = `https://api.hunter.io/v2/email-verifier?email=${encodeURIComponent(email)}&api_key=${encodeURIComponent(process.env.HUNTER_API_KEY!)}`;
  const json = (await getJson(url)) as { data?: { status?: string; accept_all?: boolean } };
  const s = json.data?.status;
  const catchAll = s === "accept_all" || json.data?.accept_all === true;
  const status: VerifyStatus =
    s === "valid" ? "verified"
    : s === "invalid" ? "invalid"
    : catchAll ? "unverified_catchall"
    : "unverified";
  return { status, catchAll, via: "hunter" };
}

/** Does the domain have MX records? Cached; used when no mailbox verifier is set. */
export async function domainAcceptsMail(ctx: ActionCtx, domain: string): Promise<boolean> {
  const key = `mx:${domain}`;
  const row = await ctx.runQuery(internal.prospect.providerCache.getInternal, { provider: "email_verify", key });
  if (row && Date.now() - row.fetchedAt <= CACHE_TTL_MS) return row.value as boolean;
  let ok = false;
  try {
    const json = (await getJson(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`, {
      headers: { Accept: "application/dns-json" },
    })) as { Answer?: Array<{ type?: number }> };
    ok = (json.Answer ?? []).some(a => a.type === 15);
  } catch {
    ok = false;
  }
  await ctx.runMutation(internal.prospect.providerCache.setInternal, { provider: "email_verify", key, value: ok });
  return ok;
}

export async function verifyEmail(ctx: ActionCtx, email: string): Promise<VerifyResult> {
  const key = email.toLowerCase();
  const row = await ctx.runQuery(internal.prospect.providerCache.getInternal, { provider: "email_verify", key });
  if (row && Date.now() - row.fetchedAt <= CACHE_TTL_MS) {
    meterFor(ctx).verifyCached++;
    return { ...(row.value as VerifyResult), via: "cache" };
  }

  let result: VerifyResult;
  try {
    if (process.env.REACHER_URL || process.env.HUNTER_API_KEY) meterFor(ctx).verifyChecks++;
    if (process.env.REACHER_URL) result = await viaReacher(key);
    else if (process.env.HUNTER_API_KEY) result = await viaHunter(key);
    else {
      const domain = key.split("@")[1] ?? "";
      const mx = await domainAcceptsMail(ctx, domain);
      // MX lookups are only domain-level; don't cache them per address.
      return { status: mx ? "unverified" : "invalid", catchAll: false, via: "mx" };
    }
  } catch {
    // Verifier down or rate-limited: don't cache, treat as unknown.
    return { status: "unverified", catchAll: false, via: process.env.REACHER_URL ? "reacher" : "hunter" };
  }
  await ctx.runMutation(internal.prospect.providerCache.setInternal, { provider: "email_verify", key, value: result });
  return result;
}

/**
 * Is the domain catch-all (accepts any address)? Probes one random local part.
 * When it is, a guessed address can only ever be "unverified_catchall".
 */
export async function isCatchAll(ctx: ActionCtx, domain: string): Promise<boolean> {
  if (!hasMailboxVerifier()) return false;
  const key = `catchall:${domain}`;
  const row = await ctx.runQuery(internal.prospect.providerCache.getInternal, { provider: "email_verify", key });
  if (row && Date.now() - row.fetchedAt <= CACHE_TTL_MS) return row.value as boolean;
  const probe = `zz-probe-${Math.random().toString(36).slice(2, 10)}@${domain}`;
  const r = await verifyEmail(ctx, probe);
  const catchAll = r.catchAll || r.status === "verified" || r.status === "unverified_catchall";
  await ctx.runMutation(internal.prospect.providerCache.setInternal, { provider: "email_verify", key, value: catchAll });
  return catchAll;
}
