import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import type { AiUsage } from "./ai.ts";
import { countryOf } from "./countries.ts";
import { groupByHost, hlOf, serperSupplierFinder, type SerperHit } from "./serper_discover.ts";

type Req = Anthropic.Beta.MessageCreateParamsNonStreaming;

/** A client whose beta.messages.parse answers from a script (queries, then the pick); requests are kept. */
function fakeClient(replies: Array<{ parsed_output: unknown; stop_reason?: string } | Error>): { client: Anthropic; requests: Req[] } {
  const requests: Req[] = [];
  const client = {
    beta: {
      messages: {
        parse: async (req: Req) => {
          requests.push({ ...req, messages: structuredClone(req.messages) });
          const r = replies.shift();
          if (!r) throw new Error("no more replies");
          if (r instanceof Error) throw r;
          return { stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 10 }, ...r };
        },
      },
    },
  } as unknown as Anthropic;
  return { client, requests };
}

type Call = { q: string; gl: string; hl: string; key: string | null };
/** Serper: answers each query from `pages` (by query text), or fails with `status`. */
function fakeSerper(pages: Record<string, SerperHit[]>, status: Record<string, number> = {}): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const f = async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as { q: string; gl: string; hl: string };
    calls.push({ ...body, key: new Headers(init.headers).get("x-api-key") });
    if (status[body.q]) return new Response("no", { status: status[body.q] });
    return Response.json({ organic: pages[body.q] ?? [] });
  };
  return { fetch: f as unknown as typeof fetch, calls };
}

const hit = (link: string, title = "t", snippet = "s"): SerperHit => ({ link, title, snippet });
const supplier = { name: "Electro SRL", website: "electro.ro", type: "distribuitor", city: "Cluj", proofUrl: "https://electro.ro/cabluri/nyy", brands: ["Prysmian", "Prysmian"], why: "vinde cabluri" };

describe("serperSupplierFinder", () => {
  it("writes queries, searches Google from the country and keeps only sites from the results", async () => {
    const { client, requests } = fakeClient([
      { parsed_output: { queries: ["cablu nyy", "distribuitor cablu nyy", "cablu nyy"] } },
      {
        parsed_output: {
          suppliers: [
            supplier,
            // Not among the results: invented, dropped.
            { ...supplier, name: "Fantoma", website: "fantoma.ro", proofUrl: null },
            // Proof page that Google never returned: kept, proof cleared.
            { ...supplier, name: "Cabluri SA", website: "https://www.cabluri.ro", proofUrl: "https://cabluri.ro/inventat" },
            // Marketplace: blocked before the pick, so not a result site either.
            { ...supplier, name: "eMAG", website: "emag.ro", proofUrl: null },
          ],
        },
      },
    ]);
    const serper = fakeSerper({
      "cablu nyy": [hit("https://electro.ro/cabluri/nyy"), hit("https://www.emag.ro/cablu"), hit("https://cabluri.ro/")],
      "distribuitor cablu nyy": [hit("https://electro.ro/cabluri/nyy"), hit("https://www.listafirme.ro/x")],
    });
    const usage: AiUsage[] = [];
    const r = await serperSupplierFinder({ client, apiKey: "k", fetch: serper.fetch, onUsage: (u) => usage.push(u) }).find({
      product: { query: "cablu NYY-J 3x2,5", brand: "Prysmian" },
      country: countryOf("ro")!,
      filters: {},
      max: 10,
    });

    // Duplicate queries collapse; each goes with the country and its language.
    expect(serper.calls.map((c) => [c.q, c.gl, c.hl, c.key])).toEqual([
      ["cablu nyy", "ro", "ro", "k"],
      ["distribuitor cablu nyy", "ro", "ro", "k"],
    ]);
    expect(r.suggestions).toEqual([
      { ...supplier, brands: ["Prysmian"] },
      { ...supplier, name: "Cabluri SA", website: "https://www.cabluri.ro", proofUrl: null, brands: ["Prysmian"] },
    ]);
    expect(r.searchUrls).toContain("https://www.emag.ro/cablu");
    // The pick step never sees blocked sites, and the results are fenced as untrusted.
    const pick = JSON.stringify(requests[1]!.messages);
    expect(pick).not.toContain("emag.ro");
    expect(pick).not.toContain("listafirme.ro");
    expect(pick).toContain("<untrusted>");
    expect(usage.map((u) => [u.purpose, u.searches, u.ok])).toEqual([
      ["plan_queries", 0, true],
      ["google_search", 2, true],
      ["pick_suppliers", 0, true],
    ]);
  });

  it("searches by the product name when Claude can't write the queries", async () => {
    const { client } = fakeClient([new Error("boom"), { parsed_output: { suppliers: [] } }]);
    const serper = fakeSerper({ "pompa Grundfos": [hit("https://pompe.de/")] });
    const r = await serperSupplierFinder({ client, apiKey: "k", fetch: serper.fetch }).find({
      product: { query: "pompa", brand: "Grundfos" },
      country: countryOf("de")!,
      filters: {},
      max: 5,
    });
    expect(serper.calls.map((c) => [c.q, c.gl, c.hl])).toEqual([["pompa Grundfos", "de", "de"]]);
    expect(r.notes[0]).toMatch(/caut după numele piesei/);
  });

  it("fails the country when every Google query fails, and notes partial failures", async () => {
    const all = fakeClient([{ parsed_output: { queries: ["a", "b"] } }]);
    await expect(
      serperSupplierFinder({ client: all.client, apiKey: "k", fetch: fakeSerper({}, { a: 403, b: 403 }).fetch }).find({ product: { query: "x" }, country: countryOf("ro")!, filters: {}, max: 5 }),
    ).rejects.toThrow(/Serper 403/);

    const some = fakeClient([{ parsed_output: { queries: ["a", "b"] } }, { parsed_output: { suppliers: [] } }]);
    const r = await serperSupplierFinder({ client: some.client, apiKey: "k", fetch: fakeSerper({ b: [hit("https://x.ro/")] }, { a: 500 }).fetch }).find({
      product: { query: "x" },
      country: countryOf("ro")!,
      filters: {},
      max: 5,
    });
    expect(r.notes).toContain("1 din 2 căutări Google n-au mers");
  });

  it("skips the pick when Google finds no company sites", async () => {
    const { client, requests } = fakeClient([{ parsed_output: { queries: ["a"] } }]);
    const r = await serperSupplierFinder({ client, apiKey: "k", fetch: fakeSerper({ a: [hit("https://www.emag.ro/x")] }).fetch }).find({
      product: { query: "x" },
      country: countryOf("ro")!,
      filters: {},
      max: 5,
    });
    expect(r.suggestions).toEqual([]);
    expect(requests).toHaveLength(1);
    expect(r.notes[0]).toMatch(/n-a găsit site-uri/);
  });

  it("needs a key", async () => {
    await expect(serperSupplierFinder({ client: fakeClient([]).client, apiKey: "" }).find({ product: { query: "x" }, country: countryOf("ro")!, filters: {}, max: 5 })).rejects.toThrow(/SERPER_API_KEY/);
  });
});

describe("groupByHost", () => {
  it("drops blocked sites and duplicate links, keeps a few pages per site in Google's order", () => {
    const by = groupByHost(
      [hit("https://a.ro/1"), hit("https://shop.emag.ro/x"), hit("https://a.ro/1"), hit("https://www.a.ro/2"), hit("https://a.ro/3"), hit("https://a.ro/4"), hit("https://b.ro/")],
      ["emag.ro"],
    );
    expect([...by.keys()]).toEqual(["a.ro", "b.ro"]);
    expect(by.get("a.ro")!.map((h) => h.link)).toEqual(["https://a.ro/1", "https://www.a.ro/2", "https://a.ro/3"]);
  });

  it("maps countries to Google's language codes", () => {
    expect([hlOf("cz"), hlOf("gr"), hlOf("at"), hlOf("zz")]).toEqual(["cs", "el", "de", "en"]);
  });
});
