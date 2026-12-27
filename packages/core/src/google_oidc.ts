/**
 * Checks a Gmail push from Google Cloud Pub/Sub (replies-realtime-plan.md, B3; setup in
 * pub-sub.md). Pub/Sub signs each push with an OIDC token (RS256 JWT) for a service
 * account we chose, for an audience we chose. Web Crypto only, so it runs in Convex's
 * default runtime. Pure apart from that: the caller fetches Google's keys.
 *
 * A valid push only says "this mailbox changed since history id N". The webhook never
 * trusts that number or acts on anything in it beyond starting a sync of our own mailbox.
 */

/** Google's signing keys for OIDC tokens, as JWKs. */
export const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
/** Clock difference allowed between Google and us. */
const SKEW_S = 5 * 60;

export interface Jwk { kid?: string; kty?: string; alg?: string; n?: string; e?: string; use?: string }
export interface Jwks { keys: Jwk[] }

export type OidcResult =
  | { ok: true; claims: Record<string, unknown> }
  | { ok: false; reason: "malformed" | "alg" | "unknown_key" | "signature" | "issuer" | "audience" | "email" | "expired" };

function b64urlBytes(s: string): Uint8Array<ArrayBuffer> | null {
  try {
    const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

function b64urlJson(s: string): Record<string, unknown> | null {
  const bytes = b64urlBytes(s);
  if (!bytes) return null;
  try {
    const v = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The key id a token was signed with, to pick (or refetch) Google's keys. */
export function jwtKid(token: string): string | null {
  const h = b64urlJson(token.split(".")[0] ?? "");
  return typeof h?.kid === "string" ? h.kid : null;
}

/**
 * True only for a token Google signed, for `audience`, as the service account `email`,
 * still in date. The caller passes the current JWKS; on "unknown_key" it may refetch once.
 */
export async function verifyGoogleOidc(
  token: string,
  expected: { audience: string; email: string },
  jwks: Jwks,
  nowMs = Date.now(),
): Promise<OidcResult> {
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };
  const [h, p, s] = parts as [string, string, string];
  const header = b64urlJson(h);
  const claims = b64urlJson(p);
  const sig = b64urlBytes(s);
  if (!header || !claims || !sig) return { ok: false, reason: "malformed" };
  // Only RS256: "none" or an HMAC alg would let anyone mint a token.
  if (header.alg !== "RS256") return { ok: false, reason: "alg" };
  const jwk = jwks.keys.find((k) => k.kid === header.kid && k.kty === "RSA");
  if (!jwk || !jwk.n || !jwk.e) return { ok: false, reason: "unknown_key" };

  let valid = false;
  try {
    const key = await crypto.subtle.importKey(
      "jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"],
    );
    valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, new TextEncoder().encode(`${h}.${p}`) as Uint8Array<ArrayBuffer>);
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, reason: "signature" };

  if (!ISSUERS.has(String(claims.iss))) return { ok: false, reason: "issuer" };
  const aud = claims.aud;
  if (!(aud === expected.audience || (Array.isArray(aud) && aud.includes(expected.audience)))) return { ok: false, reason: "audience" };
  if (typeof claims.email !== "string" || claims.email.toLowerCase() !== expected.email.toLowerCase() || claims.email_verified !== true) {
    return { ok: false, reason: "email" };
  }
  const now = nowMs / 1000;
  const exp = Number(claims.exp);
  const iat = Number(claims.iat ?? 0);
  if (!Number.isFinite(exp) || exp < now - SKEW_S || iat > now + SKEW_S) return { ok: false, reason: "expired" };
  return { ok: true, claims };
}

/** Same answer in the same time whatever the input, so the secret can't be guessed byte by byte. */
export async function sameSecret(supplied: string | null | undefined, expected: string | null | undefined): Promise<boolean> {
  if (!expected || supplied == null) return false;
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([hash(supplied), hash(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export interface GmailPush { emailAddress: string; historyId: string }

/**
 * The Gmail notification inside a Pub/Sub push body:
 * {"message":{"data":"<base64 of {emailAddress, historyId}>", ...}, "subscription": "..."}.
 */
export function parseGmailPush(body: string): GmailPush | null {
  let outer: unknown;
  try { outer = JSON.parse(body); } catch { return null; }
  const data = (outer as { message?: { data?: unknown } } | null)?.message?.data;
  if (typeof data !== "string") return null;
  const inner = b64urlJson(data);
  const email = inner?.emailAddress;
  const history = inner?.historyId;
  if (typeof email !== "string" || !email.includes("@")) return null;
  if (typeof history !== "string" && typeof history !== "number") return null;
  if (!/^\d{1,30}$/.test(String(history))) return null;
  return { emailAddress: email.toLowerCase(), historyId: String(history) };
}

/** How long Google says its keys stay valid (Cache-Control max-age), within sane bounds. */
export function jwksMaxAgeMs(cacheControl: string | null): number {
  const s = Number(/max-age=(\d+)/i.exec(cacheControl ?? "")?.[1] ?? NaN);
  return Number.isFinite(s) ? Math.min(Math.max(s, 60), 24 * 3600) * 1000 : 3600 * 1000;
}
