import { test } from "vitest";
import assert from "node:assert/strict";
import { cleanWebsite, fieldsToBuy, hasWebsite, mergeDomain, websiteKnown } from "./website";

const ok = (s: string) => { const r = cleanWebsite(s); assert.ok(r.ok, s); return r.domain; };
const bad = (s: string) => { const r = cleanWebsite(s); assert.equal(r.ok, false, s); return r.ok ? "" : r.error; };

test("cleanWebsite reduces any address to the bare host", () => {
  assert.equal(ok("https://www.firma.ro/contact"), "firma.ro");
  assert.equal(ok("HTTP://Firma.RO/?x=1#y"), "firma.ro");
  assert.equal(ok("  firma.ro  "), "firma.ro");
  assert.equal(ok("firma.ro:8080/a"), "firma.ro");
  assert.equal(ok("shop.firma.com.ro"), "shop.firma.com.ro");
  assert.equal(ok("firma.ro."), "firma.ro");
});

test("cleanWebsite rejects what isn't a website", () => {
  assert.match(bad(""), /Introduceți/);
  assert.match(bad("office@firma.ro"), /email/);
  assert.match(bad("firma"), /Nu pare/);
  assert.match(bad("firma ro"), /spații/);
  assert.match(bad("https://"), /Nu pare/);
});

test("cleanWebsite rejects social and directory sites, including subdomains", () => {
  assert.match(bad("https://www.facebook.com/firma"), /nu este site-ul propriu/);
  assert.match(bad("ro.linkedin.com/company/firma"), /nu este site-ul propriu/);
  assert.match(bad("listafirme.ro/firma-srl"), /nu este site-ul propriu/);
  assert.equal(ok("notfacebook.com"), "notfacebook.com");
});

const d = (n: string) => ({ raw: n, normalized: n });

test("mergeDomain: an empty incoming value never erases a known website", () => {
  assert.deepEqual(mergeDomain({ domain: d("firma.ro") }, null), { domain: d("firma.ro") });
});

test("mergeDomain: automated values still update automated ones", () => {
  assert.deepEqual(mergeDomain({ domain: d("old.ro") }, d("new.ro")), { domain: d("new.ro") });
  assert.deepEqual(mergeDomain(null, d("new.ro")), { domain: d("new.ro") });
  assert.deepEqual(mergeDomain(null, null), { domain: null });
});

test("mergeDomain: a person's choice always wins", () => {
  assert.deepEqual(mergeDomain({ domain: d("mine.ro"), domain_source: "manual" }, d("auto.ro")), { domain: d("mine.ro"), domain_source: "manual" });
  assert.deepEqual(mergeDomain({ domain: d("mine.ro"), domain_source: "manual" }, null), { domain: d("mine.ro"), domain_source: "manual" });
  assert.deepEqual(mergeDomain({ domain: null, domain_source: "removed" }, d("auto.ro")), { domain: null, domain_source: "removed" });
});

test("websiteKnown and fieldsToBuy: don't pay for a website we have", () => {
  assert.equal(websiteKnown({ domain: d("firma.ro") }), true);
  assert.equal(websiteKnown({ domain: null, domain_source: "removed" }), true);
  assert.equal(websiteKnown({ domain: null }), false);
  assert.equal(websiteKnown(null), false);
  assert.deepEqual(fieldsToBuy(["Administrators", "Website"], true), ["Administrators"]);
  assert.deepEqual(fieldsToBuy(["Administrators", "Website"], false), ["Administrators", "Website"]);
});

test("hasWebsite needs a website on the lead itself", () => {
  assert.equal(hasWebsite({ domain: d("firma.ro") }), true);
  assert.equal(hasWebsite({ domain: null, domain_source: "removed" }), false);
  assert.equal(hasWebsite({ domain: null }), false);
  assert.equal(hasWebsite(null), false);
});
