/** job-postings-plan.md §1 D/E (phase 3): Apify job-ad actors. Shapes are the common ones; no real run yet. */
import { test } from "vitest";
import assert from "node:assert/strict";
import { APIFY_JOB_LIMIT, fillCompany, normalizeApifyJobs } from "./job_apify";

test("the company name goes into string values only", () => {
  const input = { keyword: "{company}", nested: ["{company} SA", 3], max: 20 };
  assert.deepEqual(fillCompany(input, 'Orion "x"'), { keyword: 'Orion "x"', nested: ['Orion "x" SA', 3], max: 20 });
});

test("common actor fields: eJobs-like and LinkedIn-like items", () => {
  const ads = normalizeApifyJobs([
    { title: "Electrician întreținere", companyName: "Orion SA", location: "Alba Iulia, Alba, Romania", url: "https://www.ejobs.ro/user/locuri-de-munca/electrician/123", datePosted: "2026-11-10T08:00:00Z", salary: "4.000 - 5.000 RON", description: "<p>Mentenanță <b>utilaje</b></p>" },
    { positionName: "Maintenance Engineer", company: { name: "Orion S.A." }, location: "Romania", jobUrl: "https://ro.linkedin.com/jobs/view/987", postedAt: 1794600000000, id: "987" },
  ]);
  assert.equal(ads.length, 2);
  assert.equal(ads[0]!.ad.city, "Alba Iulia");
  assert.equal(ads[0]!.ad.postedAt, "2026-11-10");
  assert.equal(ads[0]!.ad.salaryMin, 4000);
  assert.equal(ads[0]!.ad.salaryMax, 5000);
  assert.equal(ads[0]!.ad.description, "Mentenanță utilaje");
  assert.equal(ads[1]!.ad.employerName, "Orion S.A.");
  assert.equal(ads[1]!.ad.city, null);
  assert.equal(ads[1]!.externalId, "987");
  assert.match(ads[1]!.ad.postedAt ?? "", /^\d{4}-\d{2}-\d{2}$/);
});

test("items without a title or an https URL are dropped; output is capped", () => {
  assert.deepEqual(normalizeApifyJobs([{ title: "Sudor", url: "javascript:alert(1)" }, { url: "https://x.ro/1" }, null, "x"]), []);
  assert.deepEqual(normalizeApifyJobs({ items: [] }), []);
  const many = Array.from({ length: 50 }, (_, i) => ({ title: `Job ${i}`, url: `https://x.ro/${i}` }));
  assert.equal(normalizeApifyJobs(many).length, APIFY_JOB_LIMIT);
});
