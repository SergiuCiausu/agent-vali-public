import { describe, expect, it } from "vitest";
import { offerProgress, reminderEmail, type ProgressRfq } from "./offer_progress";

const rfq = (over: Partial<ProgressRfq>): ProgressRfq => ({ id: "r1", providerId: "p1", provider: "Alfa", channel: "email", status: "sent", sentDay: "2026-12-14", itemIds: ["i1", "i2"], ...over });
const TODAY = "2026-12-15";

describe("offerProgress", () => {
  it("a draft is to send, a fresh request is waiting", () => {
    const p = offerProgress(["i1", "i2"], [rfq({ id: "d", status: "draft", sentDay: null }), rfq({ id: "w", providerId: "p2" })], [], TODAY);
    expect(p.suppliers.map((s) => [s.state, s.next])).toEqual([["draft", "send"], ["waiting", "wait"]]);
    expect(p).toMatchObject({ asked: 1, waiting: 1, allIn: false, canCompare: false });
  });

  it("past the reply window: remind by email, call by phone", () => {
    const old = "2026-12-01";
    const p = offerProgress(["i1"], [rfq({ sentDay: old, itemIds: ["i1"] }), rfq({ id: "r2", providerId: "p2", channel: "phone", sentDay: old, itemIds: ["i1"] })], [], TODAY);
    expect(p.suppliers.map((s) => s.next)).toEqual(["remind", "call"]);
    expect(p.late).toBe(2);
    expect(p.suppliers[0]!.cells).toEqual([{ itemId: "i1", state: "late" }]);
  });

  it("a proposed price waits for review before the supplier counts as done", () => {
    const p = offerProgress(["i1", "i2"], [rfq({ status: "answered" })], [{ providerId: "p1", needItemId: "i1", status: "proposed" }], TODAY);
    expect(p.suppliers[0]).toMatchObject({ state: "to_check", next: "review" });
    expect(p.allIn).toBe(false);
  });

  it("all in when each supplier priced everything, priced some or said no", () => {
    const p = offerProgress(
      ["i1", "i2"],
      [rfq({ status: "answered" }), rfq({ id: "r2", providerId: "p2", status: "answered" }), rfq({ id: "r3", providerId: "p3", status: "declined" })],
      [
        { providerId: "p1", needItemId: "i1", status: "confirmed" },
        { providerId: "p1", needItemId: "i2", status: "confirmed" },
        { providerId: "p2", needItemId: "i2", status: "confirmed" },
      ],
      TODAY,
    );
    expect(p.suppliers.map((s) => s.state)).toEqual(["done", "partial", "declined"]);
    expect(p).toMatchObject({ asked: 3, done: 3, allIn: true, canCompare: true, pricedItems: 2 });
  });

  it("a supplier that answered with questions hasn't refused and isn't done", () => {
    const of = (details: ProgressRfq["details"], status: ProgressRfq["status"] = "answered") => offerProgress(["i1", "i2"], [rfq({ status, details })], [], TODAY);
    expect(of("awaiting_client").suppliers[0]).toMatchObject({ state: "needs_details", next: "fill_details", cells: [{ state: "details" }, { state: "details" }] });
    expect(of("to_supplier").suppliers[0]).toMatchObject({ state: "offer_to_send", next: "send_offer_request" });
    expect(of("awaiting_supplier").suppliers[0]).toMatchObject({ state: "waiting", next: "wait" });
    for (const d of ["awaiting_client", "to_supplier", "awaiting_supplier"] as const) expect(of(d)).toMatchObject({ done: 0, allIn: false });
    // Without details open, an answer without prices is still a no.
    expect(of(null).suppliers[0]!.state).toBe("declined");
  });

  it("ignores pieces no longer on the deal", () => {
    const p = offerProgress(["i1"], [rfq({ status: "answered" })], [{ providerId: "p1", needItemId: "i1", status: "confirmed" }], TODAY);
    expect(p.suppliers[0]).toMatchObject({ state: "done", cells: [{ itemId: "i1", state: "priced" }] });
  });
});

describe("a request on the supplier's site", () => {
  const site = (over: Partial<ProgressRfq> = {}) => rfq({ channel: "web", status: "draft", sentDay: null, ...over });
  const quote = (needItemId: string, status: string) => ({ providerId: "p1", needItemId, status });

  it("is a price to look up, not a draft to send, and not a supplier asked", () => {
    const p = offerProgress(["i1", "i2"], [site()], [], TODAY);
    expect(p.suppliers[0]).toMatchObject({ state: "site", next: "check_site" });
    expect(p).toMatchObject({ asked: 0, late: 0, allIn: false });
  });

  it("a price found there is to check before the request closes", () => {
    const p = offerProgress(["i1", "i2"], [site()], [quote("i1", "proposed")], TODAY);
    expect(p.suppliers[0]).toMatchObject({ state: "to_check", next: "review" });
    expect(p).toMatchObject({ asked: 0, toCheck: 1 });
  });

  it("closed with a piece the site doesn't have: done for the comparison", () => {
    const p = offerProgress(["i1", "i2"], [site({ status: "answered", sentDay: TODAY, notOnSite: ["i2"] })], [quote("i1", "confirmed")], TODAY);
    expect(p.suppliers[0]).toMatchObject({ state: "partial", cells: [{ state: "priced" }, { state: "declined" }] });
    expect(p.allIn).toBe(true);
  });
});

describe("reminderEmail", () => {
  it("replies on the original subject and lists the pieces", () => {
    const m = reminderEmail({ subject: "Cerere de ofertă – Pompe", contactPerson: "Ion", sentDayText: "luni, 8 decembrie", items: ["Pompă 2 kW"], sender: "Ana" });
    expect(m.subject).toBe("Re: Cerere de ofertă – Pompe");
    expect(m.body).toContain("Bună ziua, Ion,");
    expect(m.body).toContain("- Pompă 2 kW");
    expect(m.body.endsWith("Ana")).toBe(true);
  });
});
