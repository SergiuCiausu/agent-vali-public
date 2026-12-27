/**
 * Supplier finder (find-providers): Claude suggests who sells a product, per
 * country, and this file checks every suggestion on the supplier's own site
 * before it's kept. Contact details and the "checked" filters come only from
 * those pages; what only the model says is marked "probabil".
 * The AI step is an interface (SupplierFinder) so this stays testable.
 */
import type { Country } from "./countries.ts";
import { extractProduct, isOneProduct, pageSignals, type Availability } from "./extract.ts";
import type { Fetcher, FetchResult } from "./fetcher.ts";
import { fold, sameHost, visibleText } from "./html.ts";
import { looksLikeProductUrl } from "./search.ts";
import { productPage, type ProductPageKind } from "../../core/src/product_page.ts";
import { b2bWordIn, companyIdIn, emailsIn, hostIn, hostOf, infoLinks, isMarketplace, mentions, mentionShare, phonesIn, shipsToRomania } from "./supplier_page.ts";

export const SUPPLIER_TYPES = ["producator", "distribuitor", "magazin", "altul"] as const;
export type SupplierType = (typeof SUPPLIER_TYPES)[number];
export const TYPE_LABEL: Record<SupplierType, string> = { producator: "producător", distribuitor: "distribuitor", magazin: "magazin", altul: "altul" };

export type ProductQuery = { query: string; brand?: string | null; specs?: string | null };

export type Filters = {
  types?: SupplierType[];
  b2b?: boolean;
  /** The brand must appear on the supplier's site ("marca pe site"). The product's own brand is only a search hint. */
  brand?: string | null;
  /** Authorised dealer of `brand` (or of the product's brand): asked of Claude, and the brand is checked on the site. */
  authorized?: boolean;
  publicPrices?: boolean;
  inStock?: boolean;
  shipsRo?: boolean;
  hasEmail?: boolean;
  hasCompanyId?: boolean;
  cities?: string[];
  allowMarketplaces?: boolean;
  onlyNew?: boolean;
  exclude?: string[];
  max?: number;
};

/** What the model suggests; checked before use. */
export type Suggestion = {
  name: string;
  website: string;
  type: SupplierType;
  city: string | null;
  proofUrl: string | null;
  brands: string[];
  why: string;
};

export type FinderResult = {
  suggestions: Suggestion[];
  /** Every URL the web search returned (not the model's text): proof that a page exists. */
  searchUrls: string[];
  notes: string[];
};

export interface SupplierFinder {
  find(input: { product: ProductQuery; country: Country; filters: Filters; max: number }): Promise<FinderResult>;
}

/** A supplier already in the app, for "nou" / "existent". */
export type KnownSupplier = { name: string; website: string | null; emails: string[]; active?: boolean };

export type FilterName =
  | "tip" | "b2b" | "marca" | "preturi_publice" | "stoc" | "livreaza_ro" | "email" | "cui" | "oras" | "marketplace" | "doar_noi" | "exclus";

export const FILTER_LABEL: Record<FilterName, string> = {
  tip: "tip furnizor",
  b2b: "vinde la firme (B2B)",
  marca: "marca pe site",
  preturi_publice: "prețuri pe site",
  stoc: "în stoc",
  livreaza_ro: "livrează în România",
  email: "are email",
  cui: "are CUI / cod TVA",
  oras: "oraș / județ",
  marketplace: "fără marketplace-uri",
  doar_noi: "doar furnizori noi",
  exclus: "site exclus",
};

/** "da" = seen on the site; "probabil" = only the model says so, or the site hints it. */
export type FilterResult = { filter: FilterName; result: "da" | "probabil" | "nu"; note?: string };

export type FoundSupplier = {
  name: string;
  website: string;
  host: string;
  country: string;
  type: SupplierType;
  /** Claude's suggestion, then whether the site names it. */
  city: string | null;
  why: string;
  brands: string[];
  /** The page that shows the product; null when the model gave none on this site. */
  proofUrl: string | null;
  /** The proof page was returned by the web search (not only written by the model). */
  proofFromSearch: boolean;
  /** The proof page opened and names the product. null when there was no page to check. */
  proofOk: boolean | null;
  /** What the proof page is, from reading it; null when it didn't open or only leads to the home page. */
  proofKind: ProductPageKind | null;
  /** The home page opened. */
  reachable: boolean;
  /** Reachable and the proof checks out: the supplier is real and sells the product. */
  verified: boolean;
  emails: string[];
  phones: string[];
  companyId: string | null;
  b2b: "da" | null;
  b2bWord: string | null;
  shipsRo: "da" | "probabil" | null;
  price: { value: number; currency: string | null; vatIncluded: boolean | null } | null;
  priceHidden: "la cerere" | "după login" | null;
  stock: Availability;
  brandOnSite: boolean | null;
  cityOnSite: boolean | null;
  existing: string | null;
  filters: FilterResult[];
  rejectedBy: FilterName[];
  notes: string[];
  pagesRead: number;
};

export type DiscoverOptions = {
  countries: Country[];
  filters: Filters;
  existing?: KnownSupplier[];
  /** Suggestions asked per country. */
  perCountry?: number;
  /** Suppliers checked at once. */
  concurrency?: number;
  onProgress?: (e: { kind: "country"; country: Country; suggestions: number } | { kind: "checked"; supplier: FoundSupplier }) => void;
};

export type DiscoverResult = {
  kept: FoundSupplier[];
  rejected: FoundSupplier[];
  /** How many suppliers each filter removed. */
  byFilter: Partial<Record<FilterName, number>>;
  perCountry: Array<{ country: string; suggestions: number; notes: string[] }>;
};

const ok = (r: FetchResult) => r.status >= 200 && r.status < 300 && /html|text\/plain|^$/i.test(r.contentType) && !!r.text;

function normalizeSite(website: string): { website: string; host: string } | null {
  const host = hostOf(website.trim());
  if (!host || !host.includes(".") || /\s/.test(host)) return null;
  return { website: `https://${host}/`, host };
}

/** Same supplier as one already in the app? Website host, email, or folded name. */
export function knownMatch(s: { name: string; host: string; emails: string[] }, known: KnownSupplier[]): KnownSupplier | null {
  const name = fold(s.name).replace(/\b(s\.?\s?r\.?\s?l\.?|s\.?\s?a\.?|gmbh|srl|sa|spa|s\.p\.a\.|kft|sp\. z o\.o\.|ltd|ag|kg|co)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  for (const k of known) {
    if (k.website && hostOf(k.website) === s.host) return k;
    if (k.emails.some((e) => s.emails.includes(e.toLowerCase()))) return k;
    const kn = fold(k.name).replace(/\b(s\.?\s?r\.?\s?l\.?|s\.?\s?a\.?|gmbh|srl|sa|spa|s\.p\.a\.|kft|sp\. z o\.o\.|ltd|ag|kg|co)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    if (name && name.length >= 4 && kn === name) return k;
  }
  return null;
}

/**
 * Suggestions for every country, checked on the suppliers' sites, filtered.
 * Countries run one after another (each is one Claude call); the checks run
 * `concurrency` suppliers at once, 1 request/s per site (the Fetcher's pace).
 */
export async function discoverSuppliers(fetcher: Fetcher, finder: SupplierFinder, product: ProductQuery, o: DiscoverOptions): Promise<DiscoverResult> {
  const f = o.filters;
  const max = Math.max(1, f.max ?? 15);
  const perCountry = Math.max(3, o.perCountry ?? Math.min(15, max + 5));
  const exclude = (f.exclude ?? []).map((x) => hostOf(x)).filter((x): x is string => !!x);

  const candidates: Array<{ s: Suggestion; country: string; host: string; website: string; fromSearch: boolean }> = [];
  const seen = new Set<string>();
  const report: DiscoverResult["perCountry"] = [];
  for (const country of o.countries) {
    let r: FinderResult;
    try {
      r = await finder.find({ product, country, filters: f, max: perCountry });
    } catch (e) {
      r = { suggestions: [], searchUrls: [], notes: [`eroare la căutare: ${e instanceof Error ? e.message : String(e)}`] };
    }
    report.push({ country: country.code, suggestions: r.suggestions.length, notes: r.notes });
    o.onProgress?.({ kind: "country", country, suggestions: r.suggestions.length });
    const searched = new Set(r.searchUrls.map((u) => u.replace(/#.*$/, "").replace(/\/$/, "")));
    for (const s of r.suggestions) {
      const site = normalizeSite(s.website) ?? (s.proofUrl ? normalizeSite(s.proofUrl) : null);
      if (!site || seen.has(site.host)) continue;
      seen.add(site.host);
      const proof = s.proofUrl && sameHost(s.proofUrl, site.website) ? s.proofUrl : null;
      candidates.push({
        s: { ...s, proofUrl: proof },
        country: country.code,
        ...site,
        fromSearch: !!proof && searched.has(proof.replace(/#.*$/, "").replace(/\/$/, "")),
      });
    }
  }

  const checked: FoundSupplier[] = new Array(candidates.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(Math.max(1, o.concurrency ?? 4), candidates.length) }, async () => {
      while (next < candidates.length) {
        const i = next++;
        const c = candidates[i]!;
        let found: FoundSupplier;
        try {
          found = await checkSupplier(fetcher, c, product, f, exclude, o.existing ?? []);
        } catch (e) {
          // A bug on one site must not lose the others.
          found = blank(c, [`eroare: ${e instanceof Error ? e.message : String(e)}`]);
          applyFilters(found, f, exclude, product.brand ?? null);
        }
        checked[i] = found;
        o.onProgress?.({ kind: "checked", supplier: found });
      }
    }),
  );

  const order = new Map(o.countries.map((c, i) => [c.code, i]));
  const score = (s: FoundSupplier) => (s.verified ? 4 : s.reachable ? 2 : 0) + (s.proofFromSearch ? 1 : 0) + s.filters.filter((x) => x.result === "da").length * 0.1;
  const all = checked.sort((a, b) => (order.get(a.country)! - order.get(b.country)!) || score(b) - score(a));
  const passed = all.filter((s) => !s.rejectedBy.length);
  const kept = passed.slice(0, max);
  const rejected = all.filter((s) => s.rejectedBy.length);
  const byFilter: DiscoverResult["byFilter"] = {};
  for (const s of rejected) for (const n of s.rejectedBy) byFilter[n] = (byFilter[n] ?? 0) + 1;
  return { kept, rejected, byFilter, perCountry: report };
}

function blank(c: { s: Suggestion; country: string; host: string; website: string; fromSearch: boolean }, notes: string[] = []): FoundSupplier {
  return {
    name: c.s.name.trim() || c.host,
    website: c.website,
    host: c.host,
    country: c.country,
    type: c.s.type,
    city: c.s.city,
    why: c.s.why,
    brands: c.s.brands,
    proofUrl: c.s.proofUrl,
    proofFromSearch: c.fromSearch,
    proofOk: null,
    proofKind: null,
    reachable: false,
    verified: false,
    emails: [],
    phones: [],
    companyId: null,
    b2b: null,
    b2bWord: null,
    shipsRo: null,
    price: null,
    priceHidden: null,
    stock: null,
    brandOnSite: null,
    cityOnSite: null,
    existing: null,
    filters: [],
    rejectedBy: [],
    notes,
    pagesRead: 0,
  };
}

async function checkSupplier(
  fetcher: Fetcher,
  c: { s: Suggestion; country: string; host: string; website: string; fromSearch: boolean },
  product: ProductQuery,
  f: Filters,
  exclude: string[],
  known: KnownSupplier[],
): Promise<FoundSupplier> {
  const out = blank(c);
  // Excluded and marketplace sites are dropped before any request to them.
  if (hostIn(c.host, exclude) || (!f.allowMarketplaces && isMarketplace(c.host))) {
    applyFilters(out, f, exclude, product.brand ?? null);
    return out;
  }

  const home = await fetcher.get(c.website);
  out.pagesRead++;
  out.reachable = ok(home);
  if (!out.reachable) out.notes.push(`site-ul nu s-a deschis (${home.error ?? `HTTP ${home.status}`})`);
  const base = home.finalUrl || c.website;
  const pages: string[] = out.reachable ? [home.text] : [];

  let proofHtml: string | null = null;
  if (c.s.proofUrl) {
    const p = await fetcher.get(c.s.proofUrl);
    out.pagesRead++;
    if (ok(p)) {
      proofHtml = p.text;
      const text = visibleText(p.text);
      const share = mentionShare(`${text} ${p.finalUrl}`, product.query);
      out.proofOk = share >= 0.6 || (!!product.brand && mentions(text, product.brand) && share >= 0.4);
      if (!out.proofOk) out.notes.push(`pagina dată nu pare să fie despre produs (${Math.round(share * 100)}% din cuvinte)`);
      pages.push(p.text);
      // A product no longer sold often leads to the home page.
      const landed = productPage(p.finalUrl || c.s.proofUrl);
      if (landed) out.proofKind = landed.kind === "search" ? "search" : (isOneProduct(p.text) ?? looksLikeProductUrl(landed.url)) ? "product" : "group";
    } else {
      out.proofOk = false;
      out.notes.push(`pagina produsului nu s-a deschis (${p.error ?? `HTTP ${p.status}`})`);
    }
  } else out.notes.push("Claude n-a dat o pagină de produs pe site-ul lor");

  if (out.reachable) {
    for (const link of infoLinks(home.text, base, 3)) {
      const r = await fetcher.get(link);
      out.pagesRead++;
      if (ok(r)) pages.push(r.text);
    }
  }
  out.verified = out.reachable && out.proofOk === true;

  const allHtml = pages.join("\n");
  const allText = visibleText(allHtml);
  if (pages.length) {
    out.emails = emailsIn(allHtml, c.host);
    out.phones = phonesIn(allHtml);
    out.companyId = companyIdIn(allHtml);
    out.b2bWord = b2bWordIn(allText);
    out.b2b = out.b2bWord ? "da" : null;
    out.shipsRo = shipsToRomania(allText, c.country);
    const brand = f.brand ?? product.brand;
    // A product page whose address names the brand (…/festo-dsbc-32…) counts too.
    const proofPath = out.proofOk && c.s.proofUrl ? safePath(c.s.proofUrl) : "";
    out.brandOnSite = brand ? mentions(allText, brand) || mentions(proofPath, brand) : null;
    if (f.cities?.length) out.cityOnSite = f.cities.some((city) => mentions(allText, city));
  }
  if (proofHtml) {
    const info = extractProduct(proofHtml);
    const sig = pageSignals(proofHtml);
    if (info?.price != null) out.price = { value: info.price, currency: info.currency, vatIncluded: info.vatIncluded };
    out.stock = info?.availability ?? null;
    out.priceHidden = sig.loginForPrice ? "după login" : sig.priceOnRequest ? "la cerere" : null;
  }
  const k = knownMatch({ name: out.name, host: c.host, emails: out.emails }, known);
  if (k) out.existing = `${k.name}${k.active === false ? " (inactiv)" : ""}`;

  applyFilters(out, f, exclude, product.brand);
  return out;
}

function safePath(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname).replace(/[-_/.+]+/g, " ");
  } catch {
    return "";
  }
}

/**
 * The "marca pe site" check. "nu" only when the site's pages were read and
 * none names the brand; a site that didn't open couldn't be checked, so it's
 * "probabil", like a brand that only Claude says the supplier sells.
 */
function brandResult(s: FoundSupplier, f: Filters, brand: string | null): { result: FilterResult["result"]; note?: string } {
  const claudeSays = !!brand && s.brands.some((b) => mentions(b, brand));
  if (s.brandOnSite) return f.authorized ? { result: "probabil", note: "dealer autorizat: doar după Claude" } : { result: "da" };
  if (s.brandOnSite === null) return { result: "probabil", note: "site-ul nu s-a putut citi; marca neverificată" };
  if (claudeSays) return { result: "probabil", note: "marca nu apare pe paginile citite; doar Claude spune că o vinde" };
  return { result: "nu", note: "marca nu apare pe paginile citite" };
}

/** Each active filter's result; a "nu" rejects the supplier. `productBrand`: the searched product's brand. */
export function applyFilters(s: FoundSupplier, f: Filters, exclude: string[], productBrand: string | null = null): void {
  const add = (filter: FilterName, result: FilterResult["result"], note?: string) => {
    s.filters.push({ filter, result, ...(note ? { note } : {}) });
    if (result === "nu") s.rejectedBy.push(filter);
  };
  if (hostIn(s.host, exclude)) add("exclus", "nu");
  if (!f.allowMarketplaces) add("marketplace", isMarketplace(s.host) ? "nu" : "da");
  if (s.rejectedBy.length) return;
  if (f.types?.length) add("tip", f.types.includes(s.type) ? "probabil" : "nu", TYPE_LABEL[s.type]);
  if (f.b2b) add("b2b", s.b2b === "da" ? "da" : "nu", s.b2bWord ? `„${s.b2bWord}”` : "nimic despre firme pe site");
  if (f.brand || f.authorized) {
    const b = brandResult(s, f, f.brand ?? productBrand ?? null);
    add("marca", b.result, b.note);
  }
  if (f.publicPrices) add("preturi_publice", s.price ? "da" : "nu", s.priceHidden ?? (s.price ? undefined : "fără preț pe pagina produsului"));
  if (f.inStock) add("stoc", s.stock === "in_stock" ? "da" : "nu", s.stock ?? "stoc necunoscut");
  if (f.shipsRo) add("livreaza_ro", s.shipsRo ?? "nu", s.shipsRo === "probabil" ? "livrează în UE" : s.shipsRo ? undefined : "nu scrie pe site");
  if (f.hasEmail) add("email", s.emails.length ? "da" : "nu");
  if (f.hasCompanyId) add("cui", s.companyId ? "da" : "nu");
  if (f.cities?.length) add("oras", s.cityOnSite ? "da" : s.city && f.cities.some((c) => fold(c) === fold(s.city)) ? "probabil" : "nu", s.city ?? undefined);
  if (f.onlyNew) add("doar_noi", s.existing ? "nu" : "da", s.existing ?? undefined);
}
