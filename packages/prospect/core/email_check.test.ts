import assert from "node:assert/strict";
import { test } from "vitest";
import {
  bouncedFields, emailFailed, emailPlan, liveSendBlock, originOf, pickOutreachContact, runEmailCheck, sendBlockReason,
  type CheckServices, type EmailFacts,
} from "./email_check";

const NOW = new Date("2026-11-06T12:00:00Z");
const addr = "ion.popescu@alfa.ro";
const guess = (over: EmailFacts = {}): EmailFacts => ({
  email: { normalized: addr }, email_status: "unverified", email_origin: "guessed_common", ...over,
});
const checked = (status: string, at = NOW.toISOString()): EmailFacts =>
  guess({ email_status: status, email_checked_email: addr, email_checked_at: at });

function services(over: Partial<CheckServices> = {}, answers: Record<string, string> = {}) {
  const calls: string[] = [];
  const s: CheckServices = {
    verifierSet: true,
    acceptsMail: async () => true,
    knownCatchAll: async () => false,
    rememberCatchAll: async () => {},
    verify: async (e) => { calls.push(e); return { status: answers[e] ?? "verified", catchAll: false }; },
    alternatives: () => [addr, "ipopescu@alfa.ro"],
    ...over,
  };
  return { s, calls };
}

test("published, replied and typed-in addresses are never checked", () => {
  for (const email_origin of ["published", "reply", "manual"]) {
    assert.equal(emailPlan(guess({ email_origin }), NOW.getTime()), "none", email_origin);
    assert.equal(sendBlockReason(guess({ email_origin })), null, email_origin);
  }
});

test("older contacts get their origin from where they were found", () => {
  assert.equal(originOf({ discovery_source: "website" }), "published");
  assert.equal(originOf({ discovery_source: "email_pattern" }), "guessed_common");
  assert.equal(originOf({ discovery_source: "listafirme" }), null);
  assert.equal(emailPlan(guess({ email_origin: null, discovery_source: "listafirme" }), NOW.getTime()), "check");
});

test("a verified result is reused for 30 days, then checked again", () => {
  assert.equal(emailPlan(checked("verified", "2026-10-20T00:00:00Z"), NOW.getTime()), "none");
  assert.equal(emailPlan(checked("verified", "2026-09-01T00:00:00Z"), NOW.getTime()), "check");
});

test("a catch-all address isn't checked again, and can be sent to", () => {
  assert.equal(emailPlan(checked("unverified_catchall"), NOW.getTime()), "none");
  assert.equal(sendBlockReason(checked("unverified_catchall")), null);
});

test("a bounced address is failed for good and never spends a check", async () => {
  const c = guess({ email_origin: "published", ...bouncedFields(addr, NOW) });
  assert.equal(emailPlan(c, NOW.getTime()), "failed");
  assert.match(sendBlockReason(c)!, /nu a trecut verificarea/);
  const { s, calls } = services();
  assert.equal((await runEmailCheck(c, s, NOW)).result, "failed");
  assert.deepEqual(calls, []);
});

test("changing the address drops the old result", () => {
  const moved = { ...checked("verified"), email: { normalized: "new@alfa.ro" } };
  assert.equal(emailPlan(moved, NOW.getTime()), "check");
  assert.match(sendBlockReason(moved)!, /neverificată/);
  const wasBad = { ...checked("invalid"), email: { normalized: "new@alfa.ro" } };
  assert.equal(emailFailed(wasBad), false);
});

test("a live send refuses an unchecked guess", () => {
  assert.match(sendBlockReason(guess())!, /neverificată/);
  assert.equal(sendBlockReason(checked("verified")), null);
  assert.equal(sendBlockReason({ email: null }), null);
});

test("no mail server fails for free", async () => {
  const { s, calls } = services({ acceptsMail: async () => false });
  const out = await runEmailCheck(guess(), s, NOW);
  assert.equal(out.result, "failed");
  assert.equal(out.patch?.email_status, "invalid");
  assert.equal(out.checks, 0);
  assert.deepEqual(calls, []);
});

test("without a Hunter key nothing is spent, and the send stays blocked", async () => {
  const { s, calls } = services({ verifierSet: false });
  const out = await runEmailCheck(guess(), s, NOW);
  assert.deepEqual([out.result, out.reason, out.patch], ["unchecked", "no_verifier", null]);
  assert.deepEqual(calls, []);
});

test("a common guess gets one more try when the first is invalid", async () => {
  const { s, calls } = services({}, { [addr]: "invalid" });
  const out = await runEmailCheck(guess(), s, NOW);
  assert.equal(out.result, "clear");
  assert.equal(out.checks, 2);
  assert.equal(out.patch?.email?.normalized, "ipopescu@alfa.ro");
  assert.equal(out.patch?.email_checked_email, "ipopescu@alfa.ro");
  assert.deepEqual(calls, [addr, "ipopescu@alfa.ro"]);
});

test("two invalid answers fail, at two checks and no more", async () => {
  const { s, calls } = services({}, { [addr]: "invalid", "ipopescu@alfa.ro": "invalid" });
  const out = await runEmailCheck(guess(), s, NOW);
  assert.equal(out.result, "failed");
  assert.equal(calls.length, 2);
});

test("a site-pattern guess gets one check only", async () => {
  const { s, calls } = services({}, { [addr]: "invalid" });
  const out = await runEmailCheck(guess({ email_origin: "guessed_site_pattern" }), s, NOW);
  assert.equal(out.result, "failed");
  assert.equal(calls.length, 1);
});

test("a catch-all answer is remembered for the domain", async () => {
  const seen: string[] = [];
  const { s } = services({
    verify: async () => ({ status: "unverified_catchall", catchAll: true }),
    rememberCatchAll: async (d) => { seen.push(d); },
  });
  const out = await runEmailCheck(guess(), s, NOW);
  assert.equal(out.patch?.email_status, "unverified_catchall");
  assert.deepEqual(seen, ["alfa.ro"]);
});

test("a domain already known as catch-all spends nothing", async () => {
  const { s, calls } = services({ knownCatchAll: async () => true });
  assert.equal((await runEmailCheck(guess(), s, NOW)).checks, 0);
  assert.deepEqual(calls, []);
});

test("when Hunter can't answer, nothing is saved and the send stays blocked", async () => {
  const { s } = services({ verify: async () => ({ status: "unverified", catchAll: false }) });
  const out = await runEmailCheck(guess(), s, NOW);
  assert.deepEqual([out.result, out.patch], ["unchecked", null]);
});

test("the live send uses Convex's answer, not the local copy", async () => {
  const lookup = async () => ({ found: true, reason: "blocked in Convex" });
  assert.equal(await liveSendBlock("c1", checked("verified"), lookup), "blocked in Convex");
});

test("a contact that's only local is judged on its own record", async () => {
  const lookup = async () => ({ found: false, reason: null });
  assert.equal(await liveSendBlock("c1", checked("verified"), lookup), null);
  assert.match((await liveSendBlock("c1", guess(), lookup))!, /neverificată/);
});

test("if Convex can't be read, nothing is sent", async () => {
  const lookup = async () => { throw new Error("offline"); };
  assert.match((await liveSendBlock("c1", checked("verified"), lookup))!, /offline/);
});

const row = (id: string, p: object) => ({ id, payload: p });
const read = (r: ReturnType<typeof row>) => r;

test("a person's pick wins, newest first", () => {
  const rows = [
    row("a", { chosen_lead_id: "L", email: { normalized: "a@x.ro" } }),
    row("b", { chosen_lead_id: "L", outreach_picked_at: "2026-11-01T00:00:00Z" }),
    row("c", { chosen_lead_id: null, outreach_picked_at: "2026-11-05T00:00:00Z" }),
  ];
  assert.equal(pickOutreachContact(rows, "L", read)?.id, "c");
});

test("the same contact comes back whatever the order", () => {
  const rows = [
    row("b", { chosen_lead_id: "L", email: { normalized: "b@x.ro" } }),
    row("a", { chosen_lead_id: "L", email: { normalized: "a@x.ro" } }),
    row("c", { chosen_lead_id: "L" }),
  ];
  assert.equal(pickOutreachContact(rows, "L", read)?.id, "a");
  assert.equal(pickOutreachContact([...rows].reverse(), "L", read)?.id, "a");
});

test("no contacts means no pick", () => {
  assert.equal(pickOutreachContact([], "L", read), null);
});
