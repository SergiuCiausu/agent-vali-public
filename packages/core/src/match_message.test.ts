import { describe, expect, it } from "vitest";
import { gmailSearchQueries, isAutoReply, matchMessage, type RfqTarget } from "./match_message";

const T0 = Date.parse("2026-11-20T08:00:00Z");
const rfq = (over: Partial<RfqTarget> = {}): RfqTarget => ({
  rfqId: "r1",
  dealId: "d1",
  providerId: "p1",
  emails: ["oferte@pompe.ro"],
  sentAt: T0,
  gmailThreadId: null,
  rfcMessageId: null,
  ...over,
});
const msg = (over: Partial<Parameters<typeof matchMessage>[0]> = {}) => ({
  fromEmail: "oferte@pompe.ro",
  threadId: "t9",
  inReplyTo: null,
  references: null,
  dateMs: T0 + 3600_000,
  ...over,
});

describe("matchMessage", () => {
  it("matches the thread first, even from another address", () => {
    const m = matchMessage(msg({ fromEmail: "ion@altfirma.ro", threadId: "t1" }), [rfq(), rfq({ rfqId: "r2", gmailThreadId: "t1" })]);
    expect(m).toMatchObject({ kind: "rfq", how: "thread", target: { rfqId: "r2" } });
    const byHeader = matchMessage(msg({ fromEmail: "x@y.ro", references: "<a@b> <msg-7@alfa-tehnic.example.com>" }), [rfq({ rfcMessageId: "<msg-7@alfa-tehnic.example.com>" })]);
    expect(byHeader).toMatchObject({ how: "thread" });
  });

  it("matches the exact sender, newest request first", () => {
    const m = matchMessage(msg(), [rfq({ rfqId: "old", sentAt: T0 - 86400_000 }), rfq({ rfqId: "new" })]);
    expect(m).toMatchObject({ kind: "rfq", how: "address", target: { rfqId: "new" } });
  });

  it("matches a colleague at the supplier's domain, but not on public mail domains", () => {
    expect(matchMessage(msg({ fromEmail: "Maria@Pompe.ro" }), [rfq()])).toMatchObject({ how: "domain" });
    expect(matchMessage(msg({ fromEmail: "alt@gmail.com" }), [rfq({ emails: ["furnizor@gmail.com"] })])).toBeNull();
  });

  it("ignores mail older than the request and strangers", () => {
    expect(matchMessage(msg({ dateMs: T0 - 3600_000 }), [rfq()])).toBeNull();
    expect(matchMessage(msg({ fromEmail: "newsletter@shop.ro" }), [rfq()])).toBeNull();
  });

  it("falls back to client contacts", () => {
    const m = matchMessage(msg({ fromEmail: "client@fabrica.ro" }), [rfq()], [
      { dealId: "d5", email: "client@fabrica.ro", since: T0 },
      { dealId: "d6", email: "client@fabrica.ro", since: T0 },
    ]);
    expect(m).toEqual({ kind: "client", dealIds: ["d5", "d6"] });
  });
});

describe("gmailSearchQueries", () => {
  it("names domains, or the address on public domains, in batches", () => {
    const q = gmailSearchQueries(["a@pompe.ro", "b@pompe.ro", "c@gmail.com"]);
    expect(q).toEqual(["in:inbox newer_than:3d -from:me from:(@pompe.ro OR c@gmail.com)"]);
    expect(gmailSearchQueries(Array.from({ length: 30 }, (_, i) => `x@f${i}.ro`))).toHaveLength(2);
  });
});

describe("isAutoReply", () => {
  const base = { fromEmail: "a@b.ro", subject: "Re: Cerere de ofertă", autoSubmitted: null, xAutoreply: null, precedence: null };
  it("spots out-of-office and bounces", () => {
    expect(isAutoReply(base)).toBe(false);
    expect(isAutoReply({ ...base, subject: "Răspuns automat: Cerere" })).toBe(true);
    expect(isAutoReply({ ...base, autoSubmitted: "auto-replied" })).toBe(true);
    expect(isAutoReply({ ...base, fromEmail: "mailer-daemon@google.com" })).toBe(true);
  });
});
