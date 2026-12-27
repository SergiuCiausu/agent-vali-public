/** Gmail push webhook checks (replies-realtime-plan.md, B3). Tokens are signed with a throwaway RSA key. */
import { test } from "vitest";
import assert from "node:assert/strict";
import { jwksMaxAgeMs, jwtKid, parseGmailPush, sameSecret, verifyGoogleOidc, type Jwks } from "./google_oidc";

const AUD = "https://dev-name.convex.site/webhooks/gmail";
const SA = "gmail-push-invoker@proj.iam.gserviceaccount.com";
const NOW = Date.parse("2026-11-14T10:00:00Z");
const enc = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");

async function keyPair(kid: string) {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"],
  );
  const pub = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return { privateKey: pair.privateKey, jwk: { kid, kty: "RSA", alg: "RS256", n: pub.n, e: pub.e, use: "sig" } };
}

const goodClaims = (over: Record<string, unknown> = {}) => ({
  iss: "https://accounts.google.com", aud: AUD, email: SA, email_verified: true,
  iat: NOW / 1000 - 10, exp: NOW / 1000 + 3600, sub: "1234", ...over,
});

async function sign(privateKey: CryptoKey, claims: Record<string, unknown>, header: Record<string, unknown> = { alg: "RS256", kid: "k1", typ: "JWT" }) {
  const input = `${enc(header)}.${enc(claims)}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(input));
  return `${input}.${Buffer.from(sig).toString("base64url")}`;
}

test("B3: a token Google signed for our audience and service account passes", async () => {
  const k = await keyPair("k1");
  const jwks: Jwks = { keys: [k.jwk] };
  const r = await verifyGoogleOidc(await sign(k.privateKey, goodClaims()), { audience: AUD, email: SA }, jwks, NOW);
  assert.equal(r.ok, true);
  assert.equal(jwtKid(await sign(k.privateKey, goodClaims())), "k1");
});

test("B3: anything else is refused, with the reason", async () => {
  const k = await keyPair("k1");
  const other = await keyPair("k1");
  const jwks: Jwks = { keys: [k.jwk] };
  const check = async (token: string) => {
    const r = await verifyGoogleOidc(token, { audience: AUD, email: SA }, jwks, NOW);
    return r.ok ? "ok" : r.reason;
  };
  assert.equal(await check(await sign(k.privateKey, goodClaims({ aud: "https://evil.example/hook" }))), "audience");
  assert.equal(await check(await sign(k.privateKey, goodClaims({ email: "someone@else.iam.gserviceaccount.com" }))), "email");
  assert.equal(await check(await sign(k.privateKey, goodClaims({ email_verified: false }))), "email");
  assert.equal(await check(await sign(k.privateKey, goodClaims({ iss: "https://evil.example" }))), "issuer");
  assert.equal(await check(await sign(k.privateKey, goodClaims({ exp: NOW / 1000 - 3600 }))), "expired");
  assert.equal(await check(await sign(k.privateKey, goodClaims({ iat: NOW / 1000 + 3600 }))), "expired");
  // Signed by someone else's key that claims Google's key id.
  assert.equal(await check(await sign(other.privateKey, goodClaims())), "signature");
  // A key id Google doesn't have: the caller refetches once.
  assert.equal(await check(await sign(k.privateKey, goodClaims(), { alg: "RS256", kid: "k9" })), "unknown_key");
  // "none" and HMAC algs are never accepted, whatever the signature.
  assert.equal(await check(`${enc({ alg: "none", kid: "k1" })}.${enc(goodClaims())}.`), "alg");
  assert.equal(await check(`${enc({ alg: "HS256", kid: "k1" })}.${enc(goodClaims())}.${enc("x")}`), "alg");
  // Tampered claims after signing.
  const t = (await sign(k.privateKey, goodClaims())).split(".");
  assert.equal(await check(`${t[0]}.${enc(goodClaims({ email: SA, sub: "other" }))}.${t[2]}`), "signature");
  for (const junk of ["", "a.b", "x.y.z", "....", "Bearer abc"]) assert.equal(await check(junk), "malformed", junk);
});

test("B3: an audience given as a list is accepted when ours is in it", async () => {
  const k = await keyPair("k1");
  const r = await verifyGoogleOidc(await sign(k.privateKey, goodClaims({ aud: ["x", AUD] })), { audience: AUD, email: SA }, { keys: [k.jwk] }, NOW);
  assert.equal(r.ok, true);
});

test("B3: the ?k= secret is compared exactly", async () => {
  assert.equal(await sameSecret("s3cret", "s3cret"), true);
  assert.equal(await sameSecret("s3cret ", "s3cret"), false);
  assert.equal(await sameSecret("", "s3cret"), false);
  assert.equal(await sameSecret(null, "s3cret"), false);
  assert.equal(await sameSecret("anything", ""), false, "no secret configured refuses everyone");
  assert.equal(await sameSecret("anything", undefined), false);
});

test("B3: the Gmail notification is read from the Pub/Sub body, strictly", () => {
  const push = (data: unknown) => JSON.stringify({ message: { data: Buffer.from(JSON.stringify(data)).toString("base64"), messageId: "1" }, subscription: "projects/p/subscriptions/s" });
  assert.deepEqual(parseGmailPush(push({ emailAddress: "Reply@alfa-tehnic.example.com", historyId: 98765 })), { emailAddress: "reply@alfa-tehnic.example.com", historyId: "98765" });
  assert.deepEqual(parseGmailPush(push({ emailAddress: "reply@alfa-tehnic.example.com", historyId: "98765" }))?.historyId, "98765");
  for (const bad of [
    "not json", "{}", JSON.stringify({ message: {} }), JSON.stringify({ message: { data: 42 } }),
    push({ emailAddress: "nobody", historyId: 1 }), push({ emailAddress: "a@b.ro", historyId: "1; DROP" }), push({ emailAddress: "a@b.ro" }), push([1, 2]),
  ]) assert.equal(parseGmailPush(bad), null, bad);
});

test("B3: Google's keys are cached for as long as Google says, within bounds", () => {
  assert.equal(jwksMaxAgeMs("public, max-age=19842, must-revalidate"), 19842_000);
  assert.equal(jwksMaxAgeMs("max-age=5"), 60_000);
  assert.equal(jwksMaxAgeMs("max-age=999999"), 24 * 3600_000);
  assert.equal(jwksMaxAgeMs(null), 3600_000);
});
