/**
 * The page of a product found on a supplier's site, as a button can open it
 * (docs/product-page-links-plan.md). Read from the address alone, so it also
 * works for everything saved before. Pure.
 */
import { cleanProductUrl, onSupplierSite } from "./rfq_text";

/** product = its own page; group = a category it is in; search = the site's results for it. */
export type ProductPageKind = "product" | "group" | "search";
export type ProductPage = {
  url: string;
  kind: ProductPageKind;
  /** Not on the supplier's own site: to be checked by the user. */
  otherSite: boolean;
};

export const PRODUCT_PAGE_LABEL: Record<ProductPageKind, string> = { product: "Vezi pe site", group: "Vezi categoria", search: "Caută pe site" };

const SEARCH_PATH = /\/(?:catalogsearch|search|cautare|cauta|suche|recherche)(?:\/|\.\w+$|$)/;
/** `?s=` is also a shop's own parameter, so it counts only on the home page (WordPress). */
const SEARCH_PARAMS = ["q", "search", "search_query", "keywords", "searchterm"];
const PRODUCT_PATH = /\/(?:produs|produse|product|products|artikel|articol|item|pd)\/[^/]+/;
/** The address of a category, with at most a few levels under it; a page ending in .html under one is a product. */
const GROUP_PATH = /\/(?:gruppe|product-category|categorie-produs|category|categorie|categorii|categoria|collections)(?:\/[^/]+)*\/?$/;

function kindOf(u: URL): ProductPageKind {
  const path = u.pathname.toLowerCase();
  const params = new Map([...u.searchParams].map(([k, v]) => [k.toLowerCase(), v.toLowerCase()]));
  // Shops where every page is index.php?page=… (Rulmenți Suedia) or ?route=… (OpenCart).
  const named = params.get("page") ?? params.get("route") ?? params.get("controller") ?? "";
  if (/search/.test(named) || SEARCH_PATH.test(path)) return "search";
  if (/product\/category/.test(named)) return "group";
  // A product opened from a search often keeps the words in its address.
  if (/product/.test(named) || PRODUCT_PATH.test(path) || /\.html?$/.test(path)) return "product";
  if (SEARCH_PARAMS.some((k) => params.get(k)) || (path === "/" && params.get("s"))) return "search";
  return GROUP_PATH.test(path) ? "group" : "product";
}

/** An address the app read from a site, as it is saved; "" when it isn't one that can be opened (then there is no button). */
export const foundUrl = (raw: string): string => cleanProductUrl(raw.trim().replace(/\s/g, "%20")) ?? "";

/**
 * What the button opens, or null when there is nothing safe to open or only
 * the site's home page. `kind`: from whoever read the page and knows better
 * than its address.
 */
export function productPage(raw: string | null | undefined, website: string | null = null, kind?: ProductPageKind): ProductPage | null {
  const url = raw ? cleanProductUrl(raw) : null;
  if (!url) return null;
  const u = new URL(url);
  if (/^\/(?:index\.\w+)?$/.test(u.pathname) && !u.search) return null;
  return { url, kind: kind ?? kindOf(u), otherSite: !onSupplierSite(website, url) };
}
