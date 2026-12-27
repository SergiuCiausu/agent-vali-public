/** Batch 5 (pipeline-50-plan.md): the outreach contact, the coverage goal, tiers, manual contacts. */
import { test } from "vitest";
import assert from "node:assert/strict";
import { outreachPick, type OutreachRow } from "./email_check";
import {
  DEFAULT_COVERAGE_GOAL, coverageGoalFrom, goalCoverage, manualContactProblem, parseGroups, skipsDiscovery,
} from "./contact_goals";

type R = { id: string; payload: OutreachRow & { title?: string | null }; ts?: string };
const read = (r: R) => r;
const person = (id: string, p: Partial<R["payload"]>, ts = "2026-01-01T00:00:00Z"): R =>
  ({ id, ts, payload: { kind: "person", email: { normalized: `${id}@x.ro` }, ...p } });

test("#11 the ladder first, then the better email, then seniority, then the newest", () => {
  // Same rung: a verified address wins over an unchecked one.
  let rows = [person("a", { role_group: "production" }), person("b", { role_group: "production", email_status: "verified" })];
  assert.equal(outreachPick(rows, "L", read).row?.id, "b");
  // A better rung beats a better email.
  rows = [person("a", { role_group: "maintenance" }), person("b", { role_group: "production", email_status: "verified" })];
  assert.equal(outreachPick(rows, "L", read).row?.id, "a");
  // Same rung and email: the director over the manager, read from the title.
  rows = [person("a", { role_group: "production", title: "Manager producție" }), person("b", { role_group: "production", title: "Director producție" })];
  assert.equal(outreachPick(rows, "L", read).row?.id, "b");
  // Everything equal: the freshest record.
  rows = [person("a", { role_group: "production" }, "2026-01-01T00:00:00Z"), person("b", { role_group: "production" }, "2026-05-01T00:00:00Z")];
  assert.equal(outreachPick(rows, "L", read).row?.id, "b");
});

test("#11 a pick by the ranking is labelled with why; a person's choice always wins and isn't", () => {
  const auto = outreachPick([person("a", { role_group: "maintenance", email_status: "verified" })], "L", read);
  assert.equal(auto.auto, true);
  assert.equal(auto.reason, "Șef mentenanță · email verificat");
  const rows = [
    person("a", { role_group: "maintenance", email_status: "verified" }),
    person("b", { role_group: "general", outreach_picked_at: "2026-02-01T00:00:00Z" }),
  ];
  const chosen = outreachPick(rows, "L", read);
  assert.equal(chosen.row?.id, "b");
  assert.equal(chosen.auto, false);
  assert.equal(chosen.reason, null);
  assert.equal(outreachPick([], "L", read).row, null);
});

test("#12 coverage goal: config, filled and missing", () => {
  assert.deepEqual(coverageGoalFrom(null), DEFAULT_COVERAGE_GOAL);
  assert.deepEqual(coverageGoalFrom({ coverage_goal: ["quality", "Bad Value", 3] }), ["quality"]);
  assert.deepEqual(coverageGoalFrom({ coverage_goal: [] }), DEFAULT_COVERAGE_GOAL);
  const g = goalCoverage(["production", "maintenance", "procurement"], { production: "found", maintenance: "inbox" }, { procurement: 1 });
  assert.deepEqual(g.filled, ["production", "procurement"]);
  assert.deepEqual(g.missing, ["maintenance"], "an inbox isn't a named person");
  assert.deepEqual(goalCoverage(["production"], null, {}).missing, ["production"]);
});

test("#12 the departments a run is limited to", () => {
  assert.equal(parseGroups(""), null);
  assert.equal(parseGroups(undefined), null);
  assert.deepEqual(parseGroups("procurement, maintenance quality"), ["maintenance", "procurement", "quality"], "ladder order first");
  assert.deepEqual(parseGroups(["production", "production", "<x>"]), ["production"]);
});

test("#14 discovery skips cold and nurture leads unless asked, never unscored ones", () => {
  assert.equal(skipsDiscovery("cold", false), true);
  assert.equal(skipsDiscovery("nurture", false), true);
  assert.equal(skipsDiscovery("cold", true), false);
  assert.equal(skipsDiscovery("warm", false), false);
  assert.equal(skipsDiscovery(null, false), false);
});

test("#15 a manual contact needs a full name and a way to reach them", () => {
  assert.ok(manualContactProblem({ fullName: "Ion" , email: "ion@x.ro" }));
  assert.ok(manualContactProblem({ fullName: "Ion Popescu" }));
  assert.ok(manualContactProblem({ fullName: "Ion Popescu", email: "ion@" }));
  assert.ok(manualContactProblem({ fullName: "Ion Popescu", phone: "0722" }));
  assert.ok(manualContactProblem({ fullName: "Ion Popescu", linkedinUrl: "linkedin.com/company/x" }));
  assert.equal(manualContactProblem({ fullName: "Ion Popescu", email: "ion@fabrica.ro" }), null);
  assert.equal(manualContactProblem({ fullName: "Ion Popescu", phone: "0722 123 456" }), null);
  assert.equal(manualContactProblem({ fullName: "Ion Popescu", linkedinUrl: "https://www.linkedin.com/in/ion-popescu" }), null);
});
