/** job-postings-plan.md §1 B (phase 2): careers pages, ATS detection and feeds. */
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { careersLinks, detectAts, parseAtsFeed, verifyCareersAds, buildCareersPrompt, type AtsHit } from "./job_ats";

const fixture = (name: string) => readFileSync(new URL(`./__fixtures__/jobs/${name}`, import.meta.url), "utf8");
const hit = (ats: AtsHit["ats"], slug = "acme"): AtsHit => ({ ats, slug, feedUrl: "https://feed.example/" });

test("detectAts finds the ATS a page links to, and its feed", () => {
  const a = detectAts('<a href="https://jobs.lever.co/acme-ro/123">Apply</a>', "https://acme.ro/cariere");
  assert.deepEqual(a, { ats: "lever", slug: "acme-ro", feedUrl: "https://api.lever.co/v0/postings/acme-ro?mode=json" });
  assert.equal(detectAts('<script src="https://boards.greenhouse.io/embed/job_board/js?for=acme"></script>', "https://acme.ro")?.slug, "acme");
  assert.equal(detectAts('<a href="https://job-boards.eu.greenhouse.io/acme">x</a>', "https://acme.ro")?.feedUrl, "https://boards-api.greenhouse.io/v1/boards/acme/jobs?content=true");
  assert.equal(detectAts('<a href="https://apply.workable.com/acme/">x</a>', "https://acme.ro")?.ats, "workable");
  assert.equal(detectAts('<a href="https://acme.recruitee.com/o/sudor">x</a>', "https://acme.ro")?.feedUrl, "https://acme.recruitee.com/api/offers/");
  assert.equal(detectAts('<a href="https://careers.smartrecruiters.com/AcmeGroup">x</a>', "https://acme.ro")?.slug, "AcmeGroup");
  // The ATS's own pages aren't a customer.
  assert.equal(detectAts('<a href="https://www.workable.com/pricing">x</a>', "https://acme.ro"), null);
  assert.equal(detectAts("<p>Trimiteți CV-ul la hr@acme.ro</p>", "https://acme.ro"), null);
});

test("a Teamtailor site on the company's own domain serves its feed there", () => {
  const h = detectAts('<link href="https://teamtailor-cdn.com/x.css">', "https://cariere.acme.ro/jobs");
  assert.deepEqual(h, { ats: "teamtailor", slug: "cariere.acme.ro", feedUrl: "https://cariere.acme.ro/jobs.rss" });
});

test("careersLinks keeps same-site careers links, by URL or by text", () => {
  const html = `
    <a href="/despre-noi">Despre</a>
    <a href="/cariere">Cariere</a>
    <a href="https://jobs.acme.ro/">Alătură-te echipei</a>
    <a href="/pagina-x">Locuri de muncă</a>
    <a href="https://ejobs.ro/company/acme">Joburi pe eJobs</a>
    <a href="/files/cariere.pdf">Cariere PDF</a>`;
  assert.deepEqual(careersLinks(html, "https://www.acme.ro/"), ["https://www.acme.ro/cariere", "https://jobs.acme.ro", "https://www.acme.ro/pagina-x"]);
});

test("Lever feed: title, city, date, Romania only", () => {
  const rows = JSON.parse(fixture("ats_lever.json")) as Array<Record<string, unknown>>;
  rows[1]!.country = "RO";
  (rows[1]!.categories as Record<string, unknown>).location = "Cluj-Napoca, Romania";
  const ads = parseAtsFeed(hit("lever"), JSON.stringify(rows));
  assert.equal(ads.length, 1);
  assert.equal(ads[0]!.ad.city, "Cluj-Napoca");
  assert.match(ads[0]!.ad.postedAt ?? "", /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(ads[0]!.url.startsWith("https://jobs.lever.co/"));
});

test("Greenhouse feed: escaped HTML becomes text; other countries are left out", () => {
  const j = JSON.parse(fixture("ats_greenhouse.json")) as { jobs: Array<Record<string, unknown>> };
  assert.equal(parseAtsFeed(hit("greenhouse"), JSON.stringify(j)).length, 0); // Barcelona and the like
  j.jobs[0]!.location = { name: "Bucharest, Romania" };
  const ads = parseAtsFeed(hit("greenhouse"), JSON.stringify(j));
  assert.equal(ads.length, 1);
  assert.equal(ads[0]!.ad.city, "Bucharest");
  assert.doesNotMatch(ads[0]!.ad.description, /<|&lt;/);
});

test("SmartRecruiters, Recruitee and Teamtailor feeds", () => {
  const sr = JSON.parse(fixture("ats_smartrecruiters.json")) as { content: Array<Record<string, unknown>> };
  (sr.content[0]!.location as Record<string, unknown>).country = "ro";
  (sr.content[0]!.location as Record<string, unknown>).city = "Timișoara";
  const s = parseAtsFeed(hit("smartrecruiters", "NordwerkGroup"), JSON.stringify(sr));
  assert.equal(s[0]!.ad.city, "Timișoara");
  assert.match(s[0]!.url, /^https:\/\/jobs\.smartrecruiters\.com\/NordwerkGroup\//);

  const rc = JSON.parse(fixture("ats_recruitee.json")) as { offers: Array<Record<string, unknown>> };
  assert.equal(parseAtsFeed(hit("recruitee"), JSON.stringify(rc)).length, 0); // Amsterdam
  rc.offers[0]!.country = "Romania";
  const r = parseAtsFeed(hit("recruitee"), JSON.stringify(rc));
  assert.equal(r[0]!.ad.title, "Security Engineer");

  const rss = fixture("ats_teamtailor.rss");
  assert.equal(parseAtsFeed(hit("teamtailor"), rss).length, 0); // Sweden
  const t = parseAtsFeed(hit("teamtailor"), rss.replace(/<tt:country>[^<]*<\/tt:country>/, "<tt:country>Romania</tt:country>"));
  assert.equal(t.length, 1);
  assert.ok(t[0]!.ad.title.length > 0);
  assert.doesNotMatch(t[0]!.ad.description, /<p>|&lt;/);
});

test("a bad feed gives no ads", () => {
  assert.deepEqual(parseAtsFeed(hit("lever"), "<html>"), []);
  assert.deepEqual(parseAtsFeed(hit("workable"), "{}"), []);
});

test("careers page: Claude's ads are kept only when the title is on the page", () => {
  const page = "Cariere. Căutăm: Sudor MIG-MAG, Operator CNC. Trimite-ne CV-ul.";
  const ads = verifyCareersAds({ ads: [
    { title: "Sudor MIG-MAG", city: "Arad", description: "Sudură" },
    { title: "Inginer proces", city: null, description: "x" },
    { title: "sudor mig mag", city: null, description: "dublură" },
  ] }, page);
  assert.deepEqual(ads.map((a) => a.title), ["Sudor MIG-MAG"]);
  assert.deepEqual(verifyCareersAds(null, page), []);
  assert.match(buildCareersPrompt("Acme SRL", "https://acme.ro/cariere", page), /Acme SRL/);
});
