import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  fromDirectList, fromNotice, isAcceptedDirect, noticeContractsBody, parseCpv, pickEntity, pickViewsToFetch,
  seapDigest, splitCuiName, summarize, withView,
  type DirectListRow, type NoticeContractRow, type NoticeListRow, type SeapRecord,
} from "./seap";

const fixture = <T>(name: string) => JSON.parse(readFileSync(new URL(`./__fixtures__/seap/${name}`, import.meta.url), "utf8")) as T;
type List<T> = { total: number; items: T[] };

test("splitCuiName reads every way SEAP writes a CUI", () => {
  assert.deepEqual(splitCuiName("414118 ELECTROMAGNETICA"), { cui: "414118", name: "ELECTROMAGNETICA" });
  assert.deepEqual(splitCuiName("RO 414118 ELECTROMAGNETICA"), { cui: "414118", name: "ELECTROMAGNETICA" });
  assert.deepEqual(splitCuiName("RO1234506 AEROTEH S.A."), { cui: "1234506", name: "AEROTEH S.A." });
  assert.deepEqual(splitCuiName("R24680133 \"Uzina Mecanica Delta\" S.A."), { cui: "24680133", name: "\"Uzina Mecanica Delta\" S.A." });
  assert.deepEqual(splitCuiName("RO 1234506 - AEROTEH S.A."), { cui: "1234506", name: "AEROTEH S.A." });
  assert.deepEqual(splitCuiName("Fara CUI"), { cui: null, name: "Fara CUI" });
  assert.deepEqual(splitCuiName(null), { cui: null, name: null });
});

test("parseCpv drops the check digit and the revision", () => {
  assert.deepEqual(parseCpv("09134200-9 - Motorina (Rev.2)"), { code: "09134200", name: "Motorina" });
  assert.deepEqual(parseCpv("98300000-6"), { code: "98300000", name: null });
  assert.deepEqual(parseCpv(""), { code: null, name: null });
});

test("pickEntity takes only the exact CUI, never a look-alike name", () => {
  const byCui = fixture<List<{ id: number; text: string }>>("search_suppliers_cui.json");
  assert.deepEqual(pickEntity("RO414118", byCui.items), { id: 2215, name: "ELECTROMAGNETICA" });
  const byName = fixture<List<{ id: number; text: string }>>("search_suppliers_name.json");
  assert.equal(pickEntity("400570", byName.items)?.id, 53240);
  assert.equal(pickEntity("4141", byName.items), null, "a prefix of the CUI is not the CUI");
  assert.equal(pickEntity("414118", fixture<List<never>>("search_authorities_empty.json").items), null);
  assert.equal(pickEntity("", byCui.items), null);
});

test("a direct acquisition as supplier names the authority as the other party", () => {
  const list = fixture<List<DirectListRow>>("direct_list_supplier.json");
  const r = fromDirectList(list.items[0]!, "supplier")!;
  assert.equal(r.key, "direct:119184633");
  assert.equal(r.role, "supplier");
  assert.equal(r.cpvCode, "50800000");
  assert.equal(r.valueRon, 3000);
  assert.equal(r.counterpartyCui, "6098316");
  assert.equal(r.counterpartyName, "Comuna Ponoarele Jud Mehedinti");
  assert.equal(r.externalId, "DA37621449");
  assert.equal(r.url, "https://www.e-licitatie.ro/pub/direct-acquisition/view/119184633");
  assert.ok(isAcceptedDirect(list.items[0]!));
});

test("a direct acquisition as buyer names the supplier: AEROTEH's machines", () => {
  const list = fixture<List<DirectListRow>>("direct_list_authority.json");
  const recs = list.items.map((r) => fromDirectList(r, "authority")!);
  assert.equal(recs.length, 4);
  assert.ok(recs.some((r) => /CNC/.test(r.title)));
  assert.ok(recs.every((r) => r.counterpartyCui === "16928654"));
});

test("a rejected direct acquisition is left out", () => {
  assert.equal(isAcceptedDirect({ sysDirectAcquisitionState: { id: 4, text: "Respinsa" } }), false);
});

test("withView adds the item lines but never personal fields", () => {
  const list = fixture<List<DirectListRow>>("direct_list_supplier.json");
  const rec = fromDirectList(list.items.find((r) => r.directAcquisitionId === 118884728)!, "supplier")!;
  const out = withView(rec, fixture("direct_view.json"));
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0]!.name, "Card RFID");
  assert.equal(out.items[0]!.quantity, 17);
  assert.equal(out.items[0]!.unit, "bucata");
  assert.equal(out.items[0]!.cpvCode, "98300000");
  assert.match(out.description ?? "", /RFID/);
  assert.doesNotMatch(JSON.stringify(out), /@/, "no email address is copied");
  assert.equal(withView(rec, null), rec);
});

test("an award notice as buyer takes its winner from the contracts call", () => {
  const notices = fixture<List<NoticeListRow>>("ca_notice_list.json");
  const contracts = fixture<List<NoticeContractRow>>("ca_notice_contracts.json");
  const r = fromNotice(notices.items[0]!, contracts.items)!;
  assert.equal(r.key, "award:100183710");
  assert.equal(r.role, "authority");
  assert.equal(r.kind, "award");
  assert.equal(r.cpvCode, "42632000");
  assert.equal(r.valueRon, 1195937);
  assert.equal(r.counterpartyName, "FOTON LASER");
  assert.equal(r.counterpartyCui, "13579240");
  assert.match(r.description ?? "", /Licitatie deschisa/);
  assert.match(r.finalizedAt ?? "", /^2020-12-23/);
  // A hidden value (0) is unknown, not zero; without the contracts there's no winner.
  const hidden = fromNotice(notices.items[1]!, null)!;
  assert.equal(hidden.valueRon, null);
  assert.equal(hidden.counterpartyName, null);
});

test("the contracts body carries every filter the endpoint needs", () => {
  const b = noticeContractsBody(5);
  assert.equal(b.caNoticeId, 5);
  for (const k of ["contractDate", "contractValue", "contractMinOffer", "contractMaxOffer", "sortOrder", "sysContractFrameworkType"]) assert.ok(k in b, k);
});

const rec = (over: Partial<SeapRecord>): SeapRecord => ({
  key: "direct:1", role: "supplier", kind: "direct", title: "x", description: null, cpvCode: null, cpvName: null,
  valueRon: null, publishedAt: null, finalizedAt: null, counterpartyName: null, counterpartyCui: null, items: [],
  externalId: "1", url: "u", ...over,
});

test("pickViewsToFetch reads each distinct title once, newest first, then fills up", () => {
  const rs = [
    rec({ key: "a", title: "Lampa LED", publishedAt: "2025-01-01" }),
    rec({ key: "b", title: "lampa led", publishedAt: "2025-02-01" }),
    rec({ key: "c", title: "Carduri", publishedAt: "2024-01-01" }),
    rec({ key: "d", title: "Deja citit", publishedAt: "2026-01-01", items: [{ name: "x", description: null, quantity: null, unit: null, unitPrice: null, cpvCode: null }] }),
    rec({ key: "e", kind: "award", title: "Notice" }),
  ];
  assert.deepEqual(pickViewsToFetch(rs, 2).map((r) => r.key), ["b", "c"]);
  assert.deepEqual(pickViewsToFetch(rs, 5).map((r) => r.key), ["b", "c", "a"]);
  assert.deepEqual(pickViewsToFetch(rs, 0), []);
});

test("summarize counts each side and groups CPV classes", () => {
  const s = summarize([
    rec({ cpvCode: "31520000", cpvName: "Lampi", valueRon: 100, publishedAt: "2019-05-01" }),
    rec({ cpvCode: "31527200", cpvName: "Lampi exterior", valueRon: 50.4, publishedAt: "2025-01-01" }),
    rec({ role: "authority", cpvCode: "42632000", valueRon: null }),
  ]);
  assert.equal(s.supplierCount, 2);
  assert.equal(s.authorityCount, 1);
  assert.equal(s.totalValueRon, 150);
  assert.deepEqual(s.topCpv.map((c) => [c.code.slice(0, 5), c.count]), [["31520", 1], ["31527", 1], ["42632", 1]]);
  assert.equal(s.firstRecordAt, "2019-05-01");
  assert.equal(s.lastRecordAt, "2025-01-01");
});

test("seapDigest keeps selling and buying apart and stays capped", () => {
  const rs = [
    ...Array.from({ length: 3 }, (_, i) => rec({ key: `s${i}`, title: "Lampa LED 30W", cpvCode: "31520000", cpvName: "Lampi", valueRon: 10, publishedAt: "2024-01-01" })),
    rec({ key: "a1", role: "authority", title: "Centru de prelucrare CNC", cpvCode: "42638000", publishedAt: "2019-12-18" }),
  ];
  const d = seapDigest("ACME SA", rs);
  assert.match(d, /Vinde către autorități publice: 3 înregistrări/);
  assert.match(d, /Lampa LED 30W ×3/);
  assert.match(d, /Cumpără prin SEAP.*\n.*\n.*Centru de prelucrare CNC/);
  const long = seapDigest("X", Array.from({ length: 400 }, (_, i) => rec({ key: `k${i}`, title: `Produs ${"x".repeat(200)} ${i}` })));
  assert.ok(long.length <= 6000);
  assert.doesNotMatch(seapDigest("X", rs.slice(0, 1)), /Cumpără/);
});
