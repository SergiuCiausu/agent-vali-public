import { test } from "vitest";
import assert from "node:assert/strict";
import {
  activityExcerpt,
  authorMetaOf,
  nameIsAuthor,
  buildResearchQueries,
  classifyIdentity,
  linkedinSlug,
  mentionsName,
  nameVariants,
  parseIdentityAnswer,
  postAuthorSlug,
  routeHit,
  selectHits,
  windowAroundName,
  youtubeId,
  type CandidateDoc,
  type PersonKey,
} from "./contact_identity";

const person: PersonKey = { fullName: "Ion Popescu", company: "Metalica Vest SRL", title: "Director tehnic", city: "Arad", linkedinUrl: null };
const doc = (text: string, over: Partial<CandidateDoc> = {}): CandidateDoc => ({ kind: "article", url: "https://stiri.ro/a", title: null, text, ...over });
const id = (text: string, over: Partial<CandidateDoc> = {}, p = person) => classifyIdentity(doc(text, over), p);

test("the name matches in either order, with case and diacritics ignored", () => {
  const v = nameVariants("Ion Popescu");
  assert.ok(mentionsName("Domnul POPESCU ION a declarat", v));
  assert.ok(mentionsName("ion popescu", v));
  assert.ok(mentionsName("Ștefan Mureșan", nameVariants("Stefan Muresan")));
  assert.ok(!mentionsName("Ion Popescuțu a declarat", v), "must be whole words");
});

test("a three-part name also matches its usual short form", () => {
  const v = nameVariants("Popescu Ion Vasile");
  assert.ok(mentionsName("Ion Popescu, director", v));
  assert.ok(mentionsName("Popescu Ion Vasile, administrator", v));
});

test("a one-word name can't be matched safely", () => {
  assert.deepEqual(nameVariants("Ion"), []);
  assert.equal(id("Ion a spus ceva despre Metalica Vest", {}, { ...person, fullName: "Ion" }).identity, "rejected");
});

test("name plus company is confirmed, and the legal form doesn't have to be there", () => {
  assert.equal(id("Ion Popescu de la Metalica Vest a inaugurat hala.").identity, "confirmed");
  assert.equal(id("POPESCU ION, METALICA VEST S.R.L.").identity, "confirmed");
});

test("a namesake with nothing tying them to the contact is rejected", () => {
  const v = id("Ion Popescu a câștigat maratonul de la Cluj.");
  assert.equal(v.identity, "rejected");
  assert.match(v.reason, /nothing ties/);
});

test("name plus role or city, without the company, is only probable", () => {
  assert.equal(id("Ion Popescu, director tehnic, a vorbit la conferință.").identity, "probable");
  assert.equal(id("Ion Popescu din Arad a vorbit la conferință.").identity, "probable");
});

test("the company without the name is rejected", () => {
  assert.equal(id("Metalica Vest a inaugurat o hală în Arad.").identity, "rejected");
});

test("a post by the contact's own profile is self-authored, even without the name in it", () => {
  const p = { ...person, linkedinUrl: "https://www.linkedin.com/in/ion-popescu-12/" };
  const v = classifyIdentity(doc("Mândru de echipa noastră", { kind: "linkedin_post", url: "https://www.linkedin.com/posts/ion-popescu-12_echipa-activity-1" }), p);
  assert.equal(v.identity, "confirmed");
  assert.equal(v.selfAuthored, true);
});

test("a post from a different profile is rejected even when it names the contact and company", () => {
  const p = { ...person, linkedinUrl: "https://www.linkedin.com/in/ion-popescu-12/" };
  const v = classifyIdentity(doc("Felicitări lui Ion Popescu de la Metalica Vest", { kind: "linkedin_post", url: "https://www.linkedin.com/posts/altcineva_x-activity-2" }), p);
  assert.equal(v.identity, "rejected");
  assert.equal(v.selfAuthored, false);
});

test("without a known profile, a matching post is never treated as self-authored", () => {
  const v = id("Ion Popescu de la Metalica Vest", { kind: "linkedin_post", url: "https://www.linkedin.com/posts/x_y-activity-3" });
  assert.equal(v.identity, "confirmed");
  assert.equal(v.selfAuthored, false);
});

test("linkedin slugs are read from profile and post links", () => {
  assert.equal(linkedinSlug("https://ro.linkedin.com/in/Ion-P/?x=1"), "ion-p");
  assert.equal(linkedinSlug(null), null);
  assert.equal(linkedinSlug("https://linkedin.com/in/%E0%A4%A"), "%e0%a4%a", "bad escapes don't throw");
  assert.equal(postAuthorSlug("https://www.linkedin.com/posts/ion-p_topic-activity-1"), "ion-p");
  assert.equal(postAuthorSlug("https://www.linkedin.com/feed/update/1"), null);
});

test("windows keep the text around the name in its original spelling", () => {
  const text = `${"a".repeat(3000)} Domnul ȘTEFAN MUREȘAN a spus. ${"b".repeat(3000)}`;
  const w = windowAroundName(text, nameVariants("Stefan Muresan"), 20);
  assert.ok(w.includes("ȘTEFAN MUREȘAN"));
  assert.ok(w.length < 100, String(w.length));
});

test("a window is empty without the name, stays inside the cap and merges overlaps", () => {
  const v = nameVariants("Ion Popescu");
  assert.equal(windowAroundName("nimic relevant aici", v), "");
  const many = Array.from({ length: 50 }, () => `Ion Popescu ${"x".repeat(4000)}`).join(" ");
  assert.ok(windowAroundName(many, v, 1500, 6000).length <= 6000 + 50 * 3);
  assert.equal(windowAroundName("Ion Popescu și Ion Popescu", v, 100).includes("…"), false);
});

test("queries drop quote marks and follow the chosen depth", () => {
  const p = { fullName: 'Ion "X" Popescu', company: "Metalica", linkedinUrl: null, domain: "metalica.ro", county: "Arad" };
  const ten = buildResearchQueries(p, 10);
  assert.equal(ten.length, 10);
  assert.equal(ten[0]!.q, '"Ion X Popescu" "Metalica"');
  assert.equal(buildResearchQueries(p, 18).length, 18);
});

test("a result list keeps only the person's own row, without a birth year", () => {
  const list = "101 IONESCU VASILE 1971 Club Arad 3:40:12\n102 POPESCU ION 1975 Club Arad 3:45:12\n103 POP ANA 1980 Club Cluj 3:50:01";
  const e = activityExcerpt(list, nameVariants("Ion Popescu"));
  assert.ok(e.includes("POPESCU ION"));
  assert.ok(!e.includes("IONESCU"), e);
  assert.ok(!e.includes("POP ANA"), e);
  assert.ok(!e.includes("1975"), e);
});

test("a result list on one long line is still cut around the name", () => {
  const e = activityExcerpt(`${"x ".repeat(800)}Ion Popescu${" y".repeat(800)}`, nameVariants("Ion Popescu"), 50, 800);
  assert.ok(e.length < 200, String(e.length));
});

test("authorship needs the name in the title, the opening or the author tag", () => {
  const v = nameVariants("Ion Popescu");
  assert.ok(nameIsAuthor({ title: "Blogul lui Ion Popescu", text: "x" }, v, null));
  assert.ok(nameIsAuthor({ title: null, text: "Ion Popescu scrie azi" }, v, null));
  assert.ok(nameIsAuthor({ title: null, text: "x" }, v, "Ion Popescu"));
  assert.ok(!nameIsAuthor({ title: "Echipa", text: `${"x".repeat(400)} Ion Popescu` }, v, null), "a mention deep in the page isn't authorship");
});

test("the author tag is read in either attribute order", () => {
  assert.equal(authorMetaOf('<meta name="author" content="Ion Popescu">'), "Ion Popescu");
  assert.equal(authorMetaOf("<meta content='Ana' property='article:author'/>"), "Ana");
  assert.equal(authorMetaOf('<meta name="description" content="x">'), null);
});

test("video ids come only from real YouTube links", () => {
  assert.equal(youtubeId("https://www.youtube.com/watch?v=abc123DEF_-"), "abc123DEF_-");
  assert.equal(youtubeId("https://youtu.be/abc123DEF_-?t=3"), "abc123DEF_-");
  assert.equal(youtubeId("https://www.youtube.com/shorts/abc123DEF_-"), "abc123DEF_-");
  assert.equal(youtubeId("https://evil.example/watch?v=abc123DEF_-"), null);
  assert.equal(youtubeId("https://www.youtube.com/@canal"), null);
});

test("hits are routed by where they point", () => {
  assert.equal(routeHit("https://www.youtube.com/watch?v=abc123DEF_-"), "video");
  assert.equal(routeHit("https://www.youtube.com/@canal"), "skip");
  assert.equal(routeHit("https://ro.linkedin.com/posts/x_y-activity-1"), "linkedin_post");
  assert.equal(routeHit("https://www.linkedin.com/in/x"), "linkedin_profile");
  assert.equal(routeHit("https://www.linkedin.com/company/x"), "skip");
  assert.equal(routeHit("https://www.linkedin.com/pulse/x"), "linkedin_article");
  assert.equal(routeHit("https://www.reddit.com/r/x"), "skip");
  assert.equal(routeHit("https://www.strava.com/athletes/1"), "skip");
  assert.equal(routeHit("https://zf.ro/articol"), "article");
  assert.equal(routeHit("javascript:alert(1)"), "skip");
});

test("selection dedupes, drops directories and caps each route", () => {
  const h = (link: string) => ({ title: "", snippet: "", link });
  const hits = [
    h("https://zf.ro/a?utm_source=x"), h("https://zf.ro/a"), h("https://listafirme.ro/x"),
    ...Array.from({ length: 20 }, (_, i) => h(`https://stiri.ro/${i}`)),
    ...Array.from({ length: 5 }, (_, i) => h(`https://youtu.be/video00${i}`)),
  ];
  const s = selectHits(hits, (u) => u.includes("listafirme"));
  assert.equal(s.articles.length, 12);
  assert.equal(selectHits(hits, (u) => u.includes("listafirme"), 18).articles.length, 16);
  assert.equal(s.articles[0]!.link, "https://zf.ro/a?utm_source=x");
  assert.equal(s.articles[0]!.source?.id, 10);
  assert.equal(s.articles.filter((a) => a.link.startsWith("https://zf.ro")).length, 1);
  assert.ok(!s.articles.some((a) => a.link.includes("listafirme")));
  assert.equal(s.videos.length, 3);
});

test("one busy search can't take every article slot", () => {
  const h = (link: string, group: number) => ({ title: "", snippet: "", link, group });
  const hits = [...Array.from({ length: 10 }, (_, i) => h(`https://zf.ro/${i}`, 5)), h("https://ong.ro/a", 10)];
  const s = selectHits(hits, () => false);
  assert.equal(s.articles.filter((a) => a.group === 5).length, 3);
  assert.equal(s.articles.filter((a) => a.group === 10).length, 1);
});

test("a malformed identity answer means no match", () => {
  assert.deepEqual([...parseIdentityAnswer({ same: [1, 3] }, 3)], [0, 2]);
  assert.equal(parseIdentityAnswer({ same: [0, 9, "2", 1.5] }, 3).size, 0);
  assert.equal(parseIdentityAnswer(null, 3).size, 0);
  assert.equal(parseIdentityAnswer({ same: "1" }, 3).size, 0);
});
