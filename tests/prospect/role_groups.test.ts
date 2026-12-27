import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { roleGroupFor, type TitlesConfig } from "../../packages/prospect/core/cs_names";
import { COVERAGE_ORDER, PRIORITY_LADDER, effectiveGroup, ladderRank, splitSearchGroups, unfilledGroups } from "../../packages/prospect/core/role_groups";
import { isWrongPerson, pickOutreachContact, type OutreachRow } from "../../packages/prospect/core/email_check";

const titles = JSON.parse(readFileSync("config/factory_titles.json", "utf8")) as TitlesConfig;
const sources = JSON.parse(readFileSync("config/contact_sources.json", "utf8")) as { xray_role_groups: string[]; max_search_queries_per_lead: number };

for (const [title, group] of [
  ["Șef mentenanță", "maintenance"],
  ["Director tehnic", "maintenance"],
  ["Tehnician mentenanță", "maintenance_technician"],
  ["Electrician întreținere", "maintenance_technician"],
  ["Manager producție", "production"],
  ["Manager achiziții", "procurement"],
  ["Secretară", "general"],
  ["Asistent manager", "general"],
  ["Director general", "ownership_decision_makers"],
  ["Administrator", "ownership_decision_makers"],
  ["Director general adjunct", "plant_leadership"],
] as const) {
  test(`"${title}" is ${group}`, () => assert.equal(roleGroupFor(title, titles), group));
}

test("every ladder group has titles", () => {
  for (const g of PRIORITY_LADDER) assert.ok(titles[g], g);
});

test("the search fits the per-lead budget with three mention queries", () => {
  assert.ok(sources.xray_role_groups.length + 3 <= sources.max_search_queries_per_lead);
});

test("secretariat isn't searched: it comes from the company site", () => {
  assert.ok(!sources.xray_role_groups.includes("general"));
});

test("ladder groups are searched first, in ladder order", () => {
  const { ladder, rest } = splitSearchGroups(["quality", "production", "maintenance", "supply_chain"]);
  assert.deepEqual(ladder, ["maintenance", "production"]);
  assert.deepEqual(rest, ["quality", "supply_chain"]);
});

test("a skipped group is searched in neither pass", () => {
  const { ladder, rest } = splitSearchGroups(["maintenance", "ownership_decision_makers", "quality"], ["ownership_decision_makers", "quality"]);
  assert.deepEqual([ladder, rest], [["maintenance"], []]);
});

test("listafirme administrators sit on the admin rung", () => {
  assert.equal(effectiveGroup({ seniority: "owner" }), "ownership_decision_makers");
  assert.equal(ladderRank({ seniority: "owner" }), 5);
});

test("a ladder role beats the owner flag, and the company line isn't on the ladder", () => {
  assert.equal(ladderRank({ seniority: "owner", role_group: "maintenance" }), 0);
  assert.equal(ladderRank({ kind: "company_line", role_group: "general" }), null);
  assert.equal(ladderRank({ role_group: "quality" }), null);
});

test("reception and the owner are never asked about, and the rest come best rung first", () => {
  const d = { coverage: { quality: "unfilled", general: "unfilled", ownership_decision_makers: "unfilled", procurement: "unfilled", maintenance: "found", production: "unfilled" } };
  assert.deepEqual(unfilledGroups(d), ["production", "procurement", "quality"]);
});

test("the coverage grid starts with the ladder", () => {
  assert.deepEqual(COVERAGE_ORDER.slice(0, PRIORITY_LADDER.length), [...PRIORITY_LADDER]);
});

const row = (id: string, p: OutreachRow) => ({ id, payload: { chosen_lead_id: "L", ...p } });
const read = (r: ReturnType<typeof row>) => r;
const mail = (e: string) => ({ normalized: e });

test("the highest rung with a usable channel gets the outreach", () => {
  const rows = [
    row("a", { seniority: "owner", email: mail("a@x.ro") }),
    row("b", { role_group: "production", email: mail("b@x.ro") }),
    row("c", { role_group: "maintenance" }),
  ];
  assert.equal(pickOutreachContact(rows, "L", read)?.id, "b");
});

test("a person beats an inbox on the same rung", () => {
  const rows = [
    row("a", { role_group: "maintenance", kind: "role_inbox", email: mail("a@x.ro") }),
    row("b", { role_group: "maintenance", kind: "person", email: mail("b@x.ro") }),
  ];
  assert.equal(pickOutreachContact(rows, "L", read)?.id, "b");
});

test("a failed email isn't a usable channel", () => {
  const rows = [
    row("a", { role_group: "maintenance", email: mail("a@x.ro"), email_status: "invalid" }),
    row("b", { role_group: "general", kind: "role_inbox", email: mail("b@x.ro") }),
  ];
  assert.equal(pickOutreachContact(rows, "L", read)?.id, "b");
});

test("a person's pick still beats the ladder", () => {
  const rows = [
    row("a", { role_group: "maintenance", email: mail("a@x.ro") }),
    row("b", { seniority: "owner", email: mail("b@x.ro"), outreach_picked_at: "2026-11-01T00:00:00Z" }),
  ];
  assert.equal(pickOutreachContact(rows, "L", read)?.id, "b");
});

test("a wrong person is skipped, and nobody is picked if that's all there is", () => {
  const wrong = row("a", { role_group: "maintenance", email: mail("a@x.ro"), wrong_person_at: "2026-11-01T00:00:00Z" });
  const other = row("b", { seniority: "owner", email: mail("b@x.ro") });
  assert.equal(pickOutreachContact([wrong, other], "L", read)?.id, "b");
  assert.equal(pickOutreachContact([wrong], "L", read), null);
});

test("picking someone again after they were marked wrong clears it", () => {
  assert.ok(isWrongPerson({ wrong_person_at: "2026-11-02", outreach_picked_at: "2026-11-01" }));
  assert.ok(!isWrongPerson({ wrong_person_at: "2026-11-01", outreach_picked_at: "2026-11-02" }));
});
