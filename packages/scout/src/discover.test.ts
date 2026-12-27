import { proofPage, slimFound } from "./discover_input.ts";
import { describe, expect, it } from "vitest";
import { countryOf, pickCountries } from "./countries.ts";
import { discoverSuppliers, knownMatch, type FinderResult, type Suggestion, type SupplierFinder } from "./discover.ts";
import { quickFetcher } from "./test_site.ts";

/** host → path → html. Unknown pages are 404, robots.txt included. */
function sites(map: Record<string, Record<string, string>>): { fetch: typeof fetch; hits: string[] } {
  const hits: string[] = [];
  const f = (async (input: string | URL | Request) => {
    const url = String(input instanceof Request ? input.url : input);
    const u = new URL(url);
    hits.push(`${u.hostname}${u.pathname}`);
    const body = map[u.hostname.replace(/^www\./, "")]?.[u.pathname];
    const res = new Response(body ?? "not found", { status: body ? 200 : 404, headers: { "content-type": "text/html; charset=utf-8" } });
    Object.defineProperty(res, "url", { value: url });
    return res;
  }) as typeof fetch;
  return { fetch: f, hits };
}

const sug = (s: Partial<Suggestion> & { website: string }): Suggestion => ({ name: s.website, type: "distribuitor", city: null, proofUrl: null, brands: [], why: "vinde cabluri", ...s });

function finder(by: Record<string, FinderResult>): SupplierFinder & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async find({ country }) {
      calls.push(country.code);
      return by[country.code] ?? { suggestions: [], searchUrls: [], notes: [] };
    },
  };
}

const PRODUCT = `<html><head><script type="application/ld+json">{"@type":"Product","name":"Cablu NYY-J 3x2,5","offers":{"price":"4.20","priceCurrency":"RON","availability":"https://schema.org/InStock"}}</script></head><body><h1>Cablu NYY-J 3x2,5 mm2</h1></body></html>`;
const HOME_RO = `<html><body><a href="/contact">Contact</a> Vânzări angro pentru firme. Livrare în toată țara.</body></html>`;
const CONTACT_RO = `<html><body>Email: vanzari@electro.ro Tel: 0722 111 222 CUI RO1234567 Cluj-Napoca</body></html>`;

describe("discoverSuppliers", () => {
  it("checks each suggestion on its site; contact details come from the site, not the model", async () => {
    const { fetch } = sites({
      "electro.ro": { "/": HOME_RO, "/contact": CONTACT_RO, "/cablu-nyy-j-3x2-5": PRODUCT },
      "kabel.de": { "/": `<a href="/impressum">Impressum</a> Großhandel`, "/impressum": "USt-IdNr. DE123456789 info@kabel.de", "/nyy": "<h1>Kabel NYY-J 3x2,5</h1>" },
    });
    const f = finder({
      ro: { suggestions: [sug({ name: "Electro SRL", website: "https://www.electro.ro", proofUrl: "https://electro.ro/cablu-nyy-j-3x2-5", city: "Cluj" })], searchUrls: ["https://electro.ro/cablu-nyy-j-3x2-5"], notes: [] },
      de: { suggestions: [sug({ name: "Kabel GmbH", website: "kabel.de", proofUrl: "https://kabel.de/nyy" }), sug({ name: "dup", website: "https://electro.ro/" })], searchUrls: [], notes: [] },
    });
    const r = await discoverSuppliers(quickFetcher(fetch), f, { query: "cablu NYY-J 3x2,5" }, { countries: [countryOf("ro")!, countryOf("de")!], filters: {} });
    expect(f.calls).toEqual(["ro", "de"]);
    expect(r.kept.map((s) => s.host)).toEqual(["electro.ro", "kabel.de"]); // country order; the German duplicate of electro.ro is dropped
    const ro = r.kept.find((s) => s.host === "electro.ro")!;
    expect(ro).toMatchObject({
      verified: true,
      proofOk: true,
      proofFromSearch: true,
      emails: ["vanzari@electro.ro"],
      phones: ["+40722111222"],
      companyId: "RO1234567",
      b2b: "da",
      shipsRo: "da",
      stock: "in_stock",
      price: { value: 4.2, currency: "RON", vatIncluded: null },
    });
    const de = r.kept.find((s) => s.host === "kabel.de")!;
    expect(de).toMatchObject({ verified: true, proofFromSearch: false, companyId: "DE123456789", emails: ["info@kabel.de"], shipsRo: null });
  });

  it("says whether the page is the product's own, with a price or without, or a list it is in", async () => {
    const ld = (...nodes: object[]) => `<h1>Cablu NYY-J 3x2,5</h1><script type="application/ld+json">${JSON.stringify(nodes)}</script>`;
    const item = { "@type": "Product", name: "Cablu NYY-J 3x2,5" };
    const { fetch } = sites({
      "unu.ro": { "/": "x", "/cablu": ld(item) },
      "lista.ro": { "/": "x", "/cabluri": ld(item, { ...item, name: "Cablu NYY-J 3x1,5" }) },
      "tace.ro": { "/": "x", "/cabluri": "<h1>Cablu NYY-J 3x2,5</h1>" },
      "adresa.ro": { "/": "x", "/produs/cablu-nyy": "<h1>Cablu NYY-J 3x2,5</h1>" },
      "lipsa.ro": { "/": "x" },
    });
    const of = { "unu.ro": "/cablu", "lista.ro": "/cabluri", "tace.ro": "/cabluri", "adresa.ro": "/produs/cablu-nyy", "lipsa.ro": "/cablu" };
    const f = finder({ ro: { suggestions: Object.entries(of).map(([h, p]) => sug({ website: h, proofUrl: `https://${h}${p}` })), searchUrls: [], notes: [] } });
    const r = await discoverSuppliers(quickFetcher(fetch), f, { query: "cablu NYY-J 3x2,5" }, { countries: [countryOf("ro")!], filters: {} });
    expect(Object.fromEntries(r.kept.map((s) => [s.host, proofPage(slimFound(s))?.kind ?? null]))).toEqual({ "unu.ro": "product", "lista.ro": "group", "tace.ro": "group", "adresa.ro": "product", "lipsa.ro": null });
  });

  it("filters: rejects what the site doesn't show and says which filter removed the most", async () => {
    const { fetch } = sites({
      "a.ro": { "/": "Magazin online", "/p": "<h1>Cablu NYY-J 3x2,5</h1>" },
      "b.ro": { "/": "Vânzări en-gros. office@b.ro", "/p": "<h1>Cablu NYY-J 3x2,5</h1>" },
      "c.ro": { "/": "Magazin" },
    });
    const f = finder({
      ro: {
        suggestions: [
          sug({ website: "a.ro", proofUrl: "https://a.ro/p" }),
          sug({ website: "b.ro", proofUrl: "https://b.ro/p" }),
          sug({ website: "c.ro", proofUrl: "https://c.ro/missing" }),
        ],
        searchUrls: [],
        notes: [],
      },
    });
    const r = await discoverSuppliers(quickFetcher(fetch), f, { query: "cablu NYY-J 3x2,5" }, { countries: [countryOf("ro")!], filters: { b2b: true, hasEmail: true } });
    expect(r.kept.map((s) => s.host)).toEqual(["b.ro"]);
    expect(r.rejected.map((s) => [s.host, s.rejectedBy])).toEqual([
      ["a.ro", ["b2b", "email"]],
      ["c.ro", ["b2b", "email"]],
    ]);
    expect(r.byFilter).toEqual({ b2b: 2, email: 2 });
    expect(r.rejected.find((s) => s.host === "c.ro")!.notes[0]).toMatch(/pagina produsului nu s-a deschis/);
  });

  it("drops marketplaces and excluded sites without opening them, keeps unreachable ones marked", async () => {
    const { fetch, hits } = sites({});
    const f = finder({ ro: { suggestions: [sug({ website: "https://www.emag.ro" }), sug({ website: "skip.ro" }), sug({ website: "down.ro" })], searchUrls: [], notes: [] } });
    const r = await discoverSuppliers(quickFetcher(fetch), f, { query: "x" }, { countries: [countryOf("ro")!], filters: { exclude: ["https://skip.ro/"] } });
    expect(hits.some((h) => h.startsWith("emag.ro") || h.startsWith("skip.ro"))).toBe(false);
    expect(r.rejected.map((s) => [s.host, s.rejectedBy]).sort()).toEqual([
      ["emag.ro", ["marketplace"]],
      ["skip.ro", ["exclus"]],
    ]);
    expect(r.kept).toHaveLength(1);
    expect(r.kept[0]).toMatchObject({ host: "down.ro", reachable: false, verified: false });
  });

  it("marks suppliers you already have and --only-new removes them", async () => {
    const { fetch } = sites({ "electro.ro": { "/": "x" } });
    const f = finder({ ro: { suggestions: [sug({ name: "Electro S.R.L.", website: "electro.ro" })], searchUrls: [], notes: [] } });
    const existing = [{ name: "Electro", website: "https://electro.ro", emails: [], active: false }];
    const all = await discoverSuppliers(quickFetcher(fetch), f, { query: "x" }, { countries: [countryOf("ro")!], filters: {}, existing });
    expect(all.kept[0]!.existing).toBe("Electro (inactiv)");
    const only = await discoverSuppliers(quickFetcher(fetch), f, { query: "x" }, { countries: [countryOf("ro")!], filters: { onlyNew: true }, existing });
    expect(only.kept).toHaveLength(0);
    expect(only.byFilter).toEqual({ doar_noi: 1 });
  });

  it("delivery to Romania: EU-wide delivery passes as probable", async () => {
    const { fetch } = sites({ "shop.de": { "/": "Versand europaweit." }, "local.de": { "/": "Nur Deutschland." } });
    const f = finder({ de: { suggestions: [sug({ website: "shop.de" }), sug({ website: "local.de" })], searchUrls: [], notes: [] } });
    const r = await discoverSuppliers(quickFetcher(fetch), f, { query: "x" }, { countries: [countryOf("de")!], filters: { shipsRo: true } });
    expect(r.kept.map((s) => [s.host, s.filters.find((x) => x.filter === "livreaza_ro")!.result])).toEqual([["shop.de", "probabil"]]);
    expect(r.rejected.map((s) => s.host)).toEqual(["local.de"]);
  });

  it("a brand typed for the product doesn't reject suppliers whose home page doesn't name it", async () => {
    const { fetch } = sites({ "pneu.ro": { "/": "Automatizări industriale", "/cilindri": "<h1>Cilindru pneumatic ISO 15552</h1>" } });
    const f = finder({ ro: { suggestions: [sug({ website: "pneu.ro", proofUrl: "https://pneu.ro/cilindri" })], searchUrls: [], notes: [] } });
    const r = await discoverSuppliers(quickFetcher(fetch), f, { query: "cilindru pneumatic", brand: "Festo" }, { countries: [countryOf("ro")!], filters: {} });
    expect(r.kept.map((s) => s.host)).toEqual(["pneu.ro"]);
    expect(r.kept[0]!.brandOnSite).toBe(false);
  });

  it("brand on site: 'nu' only when the pages were read and none names it", async () => {
    const { fetch } = sites({
      "da.ro": { "/": "Distribuitor", "/festo-dsbc-32": "<h1>Cilindru pneumatic DSBC 32</h1>" },
      "spune.ro": { "/": "Distribuitor", "/p": "<h1>Cilindru pneumatic</h1>" },
      "nu.ro": { "/": "Distribuitor", "/p": "<h1>Cilindru pneumatic SMC</h1>" },
    });
    const f = finder({
      ro: {
        suggestions: [
          sug({ website: "da.ro", proofUrl: "https://da.ro/festo-dsbc-32" }),
          sug({ website: "spune.ro", proofUrl: "https://spune.ro/p", brands: ["Festo"] }),
          sug({ website: "nu.ro", proofUrl: "https://nu.ro/p" }),
          sug({ website: "jos.ro" }),
        ],
        searchUrls: [],
        notes: [],
      },
    });
    const r = await discoverSuppliers(quickFetcher(fetch), f, { query: "cilindru pneumatic", brand: "Festo" }, { countries: [countryOf("ro")!], filters: { brand: "Festo" } });
    const marca = (host: string) => [...r.kept, ...r.rejected].find((s) => s.host === host)!.filters.find((x) => x.filter === "marca")!.result;
    expect(marca("da.ro")).toBe("da"); // the product page's address names it
    expect(marca("spune.ro")).toBe("probabil"); // only Claude says so
    expect(marca("jos.ro")).toBe("probabil"); // the site didn't open: not checked
    expect(marca("nu.ro")).toBe("nu");
    expect(r.rejected.map((s) => s.host)).toEqual(["nu.ro"]);
  });

  it("a finder error becomes a note, the other countries still run", async () => {
    const f: SupplierFinder = {
      async find({ country }) {
        if (country.code === "hu") throw new Error("429");
        return { suggestions: [], searchUrls: [], notes: [] };
      },
    };
    const r = await discoverSuppliers(quickFetcher(sites({}).fetch), f, { query: "x" }, { countries: [countryOf("hu")!, countryOf("ro")!], filters: {} });
    expect(r.perCountry).toEqual([
      { country: "hu", suggestions: 0, notes: ["eroare la căutare: 429"] },
      { country: "ro", suggestions: 0, notes: [] },
    ]);
  });
});

describe("knownMatch", () => {
  it("matches by host, email or name without the company form", () => {
    const known = [{ name: "Kabel Handel GmbH", website: null, emails: ["info@kh.de"] }];
    expect(knownMatch({ name: "Kabel Handel", host: "x.de", emails: [] }, known)).toBe(known[0]);
    expect(knownMatch({ name: "Other", host: "x.de", emails: ["info@kh.de"] }, known)).toBe(known[0]);
    expect(knownMatch({ name: "Other", host: "x.de", emails: [] }, known)).toBeNull();
  });
});

describe("pickCountries", () => {
  it("defaults to Romania; eu adds the neighbours; lists keep Romania first", () => {
    expect(pickCountries("ro").countries.map((c) => c.code)).toEqual(["ro"]);
    expect(pickCountries("eu").countries.map((c) => c.code)).toEqual(["ro", "hu", "bg", "de", "at", "it", "pl", "cz"]);
    expect(pickCountries("ro", "de, ro,xx").countries.map((c) => c.code)).toEqual(["ro", "de"]);
    expect(pickCountries("ro", "de,xx").unknown).toEqual(["xx"]);
    expect(pickCountries("ro", "all").countries).toHaveLength(27);
  });
});
