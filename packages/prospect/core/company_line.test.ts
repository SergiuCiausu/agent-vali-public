import assert from "node:assert/strict";
import { test } from "vitest";
import { ANAF_CONTACT_LABEL, anafPhone, companyLineKey, companyLineName, companyLinePayload, isCompanyLine, withoutCompanyLine } from "./company_line";
import { ContactPayload } from "./schemas";

test("anafPhone normalizes the formats ANAF sends", () => {
  assert.equal(anafPhone("0248500000"), "+40248500000");
  assert.equal(anafPhone("0722 123 456"), "+40722123456");
  assert.equal(anafPhone("0248.500.000"), "+40248500000");
  assert.equal(anafPhone("+40 722 123 456"), "+40722123456");
  assert.equal(anafPhone("0040722123456"), "+40722123456");
  assert.equal(anafPhone("40722123456"), "+40722123456");
  assert.equal(anafPhone("722123456"), "+40722123456");
});

test("anafPhone takes the first valid number of several", () => {
  assert.equal(anafPhone("0248500000, 0248500001"), "+40248500000");
  assert.equal(anafPhone("123; 0722123456"), "+40722123456");
});

test("anafPhone rejects what isn't a Romanian number", () => {
  for (const bad of ["", null, undefined, "0", "-", "00000", "0123456789", "07XXXXXXXX", "021123"]) {
    assert.equal(anafPhone(bad), null, String(bad));
  }
});

test("the same company always gets the same key, with or without leading zeros", () => {
  assert.equal(companyLineKey("0160796"), companyLineKey("160796"));
});

const payload = companyLinePayload({ phone: "+40248500000", leadId: "lead_1", cui: "160796", city: "Mioveni", county: "AG", companyName: " Dacia SA " });

test("the payload passes the contact schema", () => {
  assert.equal(ContactPayload.parse(payload).kind, "company_line");
});

test("it carries the lead's company name, which survives the schema and names the contact", () => {
  assert.equal(payload.company_name, "Dacia SA");
  assert.equal(ContactPayload.parse(payload).company_name, "Dacia SA");
  assert.equal(companyLineName(payload), "Dacia SA");
});

test("without a company name it falls back to the generic label", () => {
  const unnamed = companyLinePayload({ phone: "+40248500000", leadId: "lead_1", cui: "160796", city: null, county: null, companyName: "  " });
  assert.equal(unnamed.company_name, null);
  assert.equal(companyLineName(unnamed), ANAF_CONTACT_LABEL);
  assert.equal(companyLineName({}), ANAF_CONTACT_LABEL);
});

test("it's linked to the lead but never its chosen contact, and has nothing to email", () => {
  assert.deepEqual(payload.linked_lead_ids, ["lead_1"]);
  assert.equal(payload.chosen_lead_id, null);
  assert.equal(payload.email, null);
  assert.equal(payload.full_name, null);
});

test("withoutCompanyLine drops it from both row shapes", () => {
  const p = { kind: "company_line" };
  assert.equal(withoutCompanyLine([{ payload: p }, { payload: { kind: "person" } }]).length, 1);
  assert.equal(withoutCompanyLine([{ profile: p }, { profile: null }]).length, 1);
  assert.ok(isCompanyLine(p));
  assert.ok(!isCompanyLine(null));
});

