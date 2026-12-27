import { test } from "vitest";
import assert from "node:assert/strict";
import { EXCLUDED_HOSTS, RESEARCH_SOURCES, searchQueries, sectorSites, sourceForHit, type QueryContext } from "./research_sources";

const ctx: QueryContext = {
  name: "Ana Maria Popescu Ionescu", company: "Metalica Vest Grup", domain: "metalica.ro", county: "Arad", city: "Arad",
  tradeSites: ["revista-a.ro", "revista-b.ro", "revista-c.ro", "revista-d.ro"],
  associationSites: ["asoc-a.ro", "asoc-b.ro", "asoc-c.ro"], hasLinkedin: false,
};
const hit = (link: string, title = "", snippet = "") => ({ link, title, snippet });

test("there are exactly 30 sources, numbered 1 to 30", () => {
  assert.deepEqual(RESEARCH_SOURCES.map((s) => s.id).sort((a, b) => a - b), Array.from({ length: 30 }, (_, i) => i + 1));
});

test("every source has a search at both depths", () => {
  const q10 = new Set(searchQueries(ctx, 10).map((q) => q.group));
  const q18 = new Set(searchQueries(ctx, 18).map((q) => q.group));
  for (const s of RESEARCH_SOURCES) {
    assert.ok(q10.has(s.searchGroup10), `${s.id} at 10`);
    assert.ok(q18.has(s.searchGroup18), `${s.id} at 18`);
  }
});

test("each depth uses exactly its number of searches when everything is known", () => {
  assert.equal(searchQueries(ctx, 10).length, 10);
  assert.equal(searchQueries(ctx, 18).length, 18);
});

test("no query goes over Google's 32-word limit, even with long names and full sector lists", () => {
  for (const depth of [10, 18] as const) {
    for (const { q } of searchQueries(ctx, depth)) assert.ok(q.split(/\s+/).length <= 32, q);
  }
});

test("a search with nothing to target isn't spent", () => {
  const bare = { ...ctx, domain: null, county: null, city: null };
  assert.equal(searchQueries(bare, 10).length, 9);
  assert.equal(searchQueries(bare, 18).length, 16);
});

test("a malformed domain can't change the query's shape", () => {
  const q = searchQueries({ ...ctx, domain: 'x.ro" OR "evil' }, 10);
  assert.equal(q.length, 9);
});

test("the profile search is skipped when the LinkedIn URL is known", () => {
  assert.ok(searchQueries(ctx, 10)[1]!.q.includes("linkedin.com/in"));
  assert.ok(!searchQueries({ ...ctx, hasLinkedin: true }, 10)[1]!.q.includes("linkedin.com/in"));
});

test("a hit is matched to its site wherever it was found", () => {
  assert.equal(sourceForHit(hit("https://www.zf.ro/a"), 1, 10)?.id, 10);
  assert.equal(sourceForHit(hit("https://autor.substack.com/p/x"), 1, 18)?.id, 5);
  assert.equal(sourceForHit(hit("https://ro.linkedin.com/pulse/x"), 2, 10)?.id, 6);
  assert.equal(sourceForHit(hit("https://zf.ro.evil.example/a"), undefined, 10), null);
});

test("sources sharing a search are told apart by their words", () => {
  assert.equal(sourceForHit(hit("https://cursa.ro/r", "Rezultate maraton Arad"), 10, 10)?.id, 30);
  assert.equal(sourceForHit(hit("https://ong.ro/x", "Voluntar la fundație"), 10, 10)?.id, 29);
  assert.equal(sourceForHit(hit("https://uni.ro/x", "Absolvenți de succes"), 10, 10)?.id, 28);
  assert.equal(sourceForHit(hit("https://firma.ro/blog/x"), 3, 10)?.id, 2);
});

test("a search's general source is the fallback, and an unclear hit stays unattributed", () => {
  assert.equal(sourceForHit(hit("https://firma.ro/echipa"), 3, 10)?.id, 1);
  assert.equal(sourceForHit(hit("https://ion.ro/"), 4, 10)?.id, 3);
  assert.equal(sourceForHit(hit("https://altceva.ro/"), 18, 18), null);
  assert.equal(sourceForHit(hit("not a url"), 3, 10), null);
});

test("result lists keep little text, and only they do", () => {
  for (const s of RESEARCH_SOURCES) assert.equal(s.windowRadius === 200, s.authorship === "activity", String(s.id));
});

test("excluded sites aren't sources", () => {
  for (const s of RESEARCH_SOURCES) for (const h of s.hosts ?? []) assert.ok(!EXCLUDED_HOSTS.some((x) => h.includes(x)), h);
});

test("sector sites combine the division's with the shared ones", () => {
  const map = { default: { trade: ["t.ro"] }, "10": { trade: ["a.ro"], associations: ["b.ro"] } };
  assert.deepEqual(sectorSites(map, "1013"), { trade: ["a.ro", "t.ro"], associations: ["b.ro"] });
  assert.deepEqual(sectorSites(map, "9999"), { trade: ["t.ro"], associations: [] });
  assert.deepEqual(sectorSites(null, null), { trade: [], associations: [] });
});
