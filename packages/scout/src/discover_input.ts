/**
 * The supplier finder's input from the app (the "Caută furnizori pe web"
 * dialog) and its stored output. Pure: Convex validates with these before a
 * search starts, and stores `slimFound` rows. The CLI shares the estimate.
 */
import { pickCountries, type Country } from "./countries.ts";
import { looksLikeProductUrl } from "./search.ts";
import { foundUrl, productPage, type ProductPage } from "../../core/src/product_page.ts";
import { SUPPLIER_TYPES, type Filters, type FoundSupplier, type ProductQuery, type SupplierType } from "./discover.ts";

/** Serper's price per Google query (standard plan, ~$1 / 1,000), for the cost log and the estimate. */
export const SERPER_USD_PER_QUERY = 0.001;
/** Google queries per country. */
export const SEARCHES_DEFAULT = 6;
export const SEARCHES_MAX = 10;
export const MAX_DEFAULT = 15;
export const MAX_MAX = 30;
export const COUNTRIES_MAX = 10;

/** What the dialog sends. Everything optional except the query; unknown keys are ignored. */
export type FinderInputRaw = {
  query?: unknown;
  brand?: unknown;
  specs?: unknown;
  scope?: unknown;
  countries?: unknown;
  searches?: unknown;
  filters?: Partial<Record<keyof Filters, unknown>> | null;
};

export type FinderInput = { product: ProductQuery; countries: Country[]; searches: number; filters: Filters };

const str = (v: unknown, max: number): string | null => {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  return s ? s.slice(0, max) : null;
};
const strList = (v: unknown, maxItems: number, maxLen: number): string[] => {
  const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  return [...new Set(raw.map((x) => str(x, maxLen)).filter((x): x is string => !!x))].slice(0, maxItems);
};
const int = (v: unknown, min: number, max: number, dflt: number): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : dflt;
};

/** Cleans and checks the dialog's input; `error` says what to fix, in Romanian. */
export function cleanFinderInput(raw: FinderInputRaw): { ok: true; value: FinderInput } | { ok: false; error: string } {
  const query = str(raw.query, 300);
  if (!query || query.length < 2) return { ok: false, error: "Scrie ce cauți (piesa sau echipamentul)." };
  const scope = raw.scope === "eu" ? "eu" : "ro";
  const list = Array.isArray(raw.countries) ? raw.countries.join(",") : typeof raw.countries === "string" ? raw.countries : null;
  const { countries, unknown } = pickCountries(scope, list);
  if (unknown.length) return { ok: false, error: `Țări necunoscute: ${unknown.join(", ")}.` };
  if (!countries.length) return { ok: false, error: "Alege cel puțin o țară." };
  if (countries.length > COUNTRIES_MAX) return { ok: false, error: `Cel mult ${COUNTRIES_MAX} țări într-o căutare.` };

  const f = raw.filters ?? {};
  const bool = (k: keyof Filters) => f[k] === true;
  const types = strList(f.types, SUPPLIER_TYPES.length, 20).filter((t): t is SupplierType => (SUPPLIER_TYPES as readonly string[]).includes(t));
  // The product's brand (raw.brand) is only a hint for Claude's search. The
  // "marca pe site" check runs only when asked: filters.brand, or a dealer.
  const productBrand = str(raw.brand, 80);
  const brand = str(f.brand, 80);
  const filters: Filters = {
    ...(types.length ? { types } : {}),
    ...(bool("b2b") ? { b2b: true } : {}),
    ...(brand ? { brand } : {}),
    // A dealer of what? Only with a brand.
    ...(bool("authorized") && (brand ?? productBrand) ? { authorized: true } : {}),
    ...(bool("publicPrices") ? { publicPrices: true } : {}),
    ...(bool("inStock") ? { inStock: true } : {}),
    ...(bool("shipsRo") ? { shipsRo: true } : {}),
    ...(bool("hasEmail") ? { hasEmail: true } : {}),
    ...(bool("hasCompanyId") ? { hasCompanyId: true } : {}),
    ...(strList(f.cities, 10, 60).length ? { cities: strList(f.cities, 10, 60) } : {}),
    ...(bool("allowMarketplaces") ? { allowMarketplaces: true } : {}),
    ...(bool("onlyNew") ? { onlyNew: true } : {}),
    ...(strList(f.exclude, 30, 200).length ? { exclude: strList(f.exclude, 30, 200) } : {}),
    max: int(f.max, 1, MAX_MAX, MAX_DEFAULT),
  };
  return {
    ok: true,
    value: {
      product: { query, brand: productBrand, specs: str(raw.specs, 1000) },
      countries,
      searches: int(raw.searches, 1, SEARCHES_MAX, SEARCHES_DEFAULT),
      filters,
    },
  };
}

/**
 * Rough cost in USD per product and country (serper_discover.ts): the Google
 * queries on Serper plus the two Claude Haiku calls (writing the queries,
 * picking the suppliers from the results), about half a cent together.
 */
export function estimateFinderCostUsd(countries: number, searches: number, products = 1): number {
  return products * countries * (searches * SERPER_USD_PER_QUERY + 0.005);
}

/**
 * A need item's component, as core's need_items.ts stores it. Kept local (with
 * the same text as core's componentText, see the test) because core's
 * extensionless imports don't load in the plain-Node CLI that imports this file.
 */
type Component = { description: string; qty: number | null; unit: string | null; specs: string | null };

export function componentLine(c: Component): string {
  const qty = c.qty !== null ? `${String(c.qty).replace(".", ",")}${c.unit && c.unit !== "buc" ? ` ${c.unit}` : ""} × ` : "";
  return `${qty}${c.description}${c.specs ? ` (${c.specs})` : ""}`;
}

/** The finder's query for a need item; an equipment is searched as the whole assembly. */
export function itemQuery(i: {
  description: string;
  brand: string | null;
  specs: string | null;
  kind?: "piece" | "equipment" | null;
  components?: Component[];
}): ProductQuery {
  const parts = i.kind === "equipment" && i.components?.length ? `componență: ${i.components.map(componentLine).join("; ")}` : null;
  return { query: i.description, brand: i.brand, specs: [i.specs, parts].filter(Boolean).join(" · ") || null };
}

/** What the app stores of a checked supplier (drops pagesRead, b2bWord, the raw flags it re-derives). */
export type StoredSupplier = Pick<
  FoundSupplier,
  | "name" | "website" | "host" | "country" | "type" | "city" | "why" | "brands" | "proofUrl" | "proofOk" | "reachable" | "verified"
  | "emails" | "phones" | "companyId" | "b2b" | "shipsRo" | "price" | "priceHidden" | "stock" | "existing" | "filters" | "rejectedBy" | "notes"
> & { /** Missing on suppliers found before 2026-12-19. */ proofKind?: FoundSupplier["proofKind"] };

/** The page of the product, or its category, on the supplier's site; null when the page wasn't seen to be about it. */
export function proofPage(s: Pick<StoredSupplier, "proofUrl" | "proofOk" | "proofKind" | "price" | "website">): ProductPage | null {
  if (!s.proofUrl || s.proofKind === null || !(s.proofOk || s.price)) return null;
  // Suppliers found before the page's kind was kept: a price was read from a product.
  return productPage(s.proofUrl, s.website, s.proofKind ?? (s.price || looksLikeProductUrl(s.proofUrl) ? "product" : "group"));
}

export function slimFound(s: FoundSupplier): StoredSupplier {
  return {
    name: s.name.slice(0, 200),
    website: s.website,
    host: s.host,
    country: s.country,
    type: s.type,
    city: s.city,
    why: s.why.slice(0, 400),
    brands: s.brands.slice(0, 20),
    proofUrl: (s.proofUrl && foundUrl(s.proofUrl)) || null,
    proofOk: s.proofOk,
    proofKind: s.proofKind,
    reachable: s.reachable,
    verified: s.verified,
    emails: s.emails.slice(0, 10),
    phones: s.phones.slice(0, 10),
    companyId: s.companyId,
    b2b: s.b2b,
    shipsRo: s.shipsRo,
    price: s.price,
    priceHidden: s.priceHidden,
    stock: s.stock,
    existing: s.existing,
    filters: s.filters,
    rejectedBy: s.rejectedBy,
    notes: s.notes.slice(0, 10).map((n) => n.slice(0, 300)),
  };
}

/** Best first: checked on the site, then reachable, then with an email. */
export function supplierRank(s: Pick<StoredSupplier, "verified" | "reachable" | "emails">): number {
  return (s.verified ? 4 : 0) + (s.reachable ? 2 : 0) + (s.emails.length ? 1 : 0);
}
