/**
 * A product page → what we need for a price (web-scout-plan.md §2):
 * JSON-LD Product/Offer first, then microdata, then <meta> price tags.
 * Plus page signals that decide whether the site is usable at all:
 * VAT wording, "preț la cerere", prices only after login. Pure.
 */
import { attrs, decodeEntities, fold, meta, visibleText } from "./html.ts";
import { leadFromQuantity, parseLeadTime, type LeadTime } from "./lead_time.ts";

export type Availability = "in_stock" | "out_of_stock" | "preorder" | "on_request" | null;

export type ProductInfo = {
  title: string | null;
  sku: string | null;
  gtin: string | null;
  brand: string | null;
  price: number | null;
  currency: string | null;
  /** From the structured data only; page wording is in PageSignals. */
  vatIncluded: boolean | null;
  availability: Availability;
  /** Delivery time from the structured data (offers.deliveryLeadTime / shippingDetails), in days. */
  leadTimeDays?: number | null;
  source: "jsonld" | "microdata" | "meta";
};

export type PageSignals = {
  /** "cu" = page says prices include VAT, "fara" = without, "ambele" = shows both. */
  vat: "cu" | "fara" | "ambele" | null;
  priceOnRequest: boolean;
  loginForPrice: boolean;
};

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };

const isObj = (x: Json | undefined): x is Obj => !!x && typeof x === "object" && !Array.isArray(x);

/** Every JSON-LD node on the page, @graph and arrays flattened. Broken blocks are skipped. */
export function jsonLdNodes(html: string): Obj[] {
  const out: Obj[] = [];
  const walk = (x: Json | undefined) => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!isObj(x)) return;
    out.push(x);
    if (Array.isArray(x["@graph"])) walk(x["@graph"]);
  };
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    const raw = m[1]!.trim().replace(/^<!--|-->$/g, "");
    try {
      walk(JSON.parse(raw) as Json);
    } catch {
      // Some sites leave raw newlines or trailing commas; try once more, then give up on the block.
      try {
        walk(JSON.parse(raw.replace(/[\u0000-\u001f]+/g, " ").replace(/,\s*([}\]])/g, "$1")) as Json);
      } catch {
        /* skipped */
      }
    }
  }
  return out;
}

export function hasType(n: Obj, type: string): boolean {
  const t = n["@type"];
  const list = Array.isArray(t) ? t : [t];
  return list.some((x) => typeof x === "string" && x.replace(/^https?:\/\/schema\.org\//, "").toLowerCase() === type.toLowerCase());
}

const str = (x: Json | undefined): string | null => {
  if (typeof x === "string") return decodeEntities(x).trim() || null;
  if (typeof x === "number") return String(x);
  if (isObj(x)) return str(x.name ?? x["@value"]);
  if (Array.isArray(x)) return str(x[0]);
  return null;
};

/**
 * "1.234,56", "1 234,56 lei", "1,234.56", "412.5", 412.5 → number. Romanian
 * pages use "," for decimals and "." for thousands; JSON-LD uses ".".
 */
export function parsePrice(x: unknown): number | null {
  if (typeof x === "number") return Number.isFinite(x) && x > 0 ? x : null;
  if (typeof x !== "string") return null;
  let s = x.replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? "." : ",";
    const thou = dec === "." ? "," : ".";
    s = s.split(thou).join("").replace(dec, ".");
  } else if (lastComma >= 0) {
    // "12,5" / "12,50" decimals; "1,234" thousands.
    const after = s.length - lastComma - 1;
    s = after === 3 && s.indexOf(",") === lastComma && s.length > 4 ? s.replace(",", "") : s.split(",").join(".");
    if ((s.match(/\./g) ?? []).length > 1) s = s.replace(/\.(?=.*\.)/g, "");
  } else if ((s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, ""); // "1.234.567"
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function parseAvailability(x: string | null): Availability {
  if (!x) return null;
  const v = fold(x).replace(/^https?:\/\/schema\.org\//, "").replace(/[\s_-]/g, "");
  if (/instock|limitedavailability|onlineonly|instoreonly|instoc|disponibil/.test(v)) return "in_stock";
  if (/outofstock|soldout|discontinued|indisponibil|stocepuizat/.test(v)) return "out_of_stock";
  if (/preorder|presale|backorder/.test(v)) return "preorder";
  if (/lacerere|onrequest/.test(v)) return "on_request";
  return null;
}

function firstOffer(offers: Json | undefined): Obj | null {
  if (Array.isArray(offers)) {
    const list = offers.filter(isObj);
    // The cheapest priced one, so variants don't hide the "from" price.
    const priced = list.filter((o) => offerPrice(o) !== null).sort((a, b) => offerPrice(a)! - offerPrice(b)!);
    return priced[0] ?? list[0] ?? null;
  }
  if (!isObj(offers)) return null;
  if (hasType(offers, "AggregateOffer") && offers.offers) {
    const inner = firstOffer(offers.offers);
    if (inner && offerPrice(inner) !== null) return inner;
  }
  return offers;
}

function priceSpecs(o: Obj): Obj[] {
  const ps = o.priceSpecification;
  return (Array.isArray(ps) ? ps : [ps]).filter(isObj);
}

function offerPrice(o: Obj): number | null {
  return parsePrice(o.price) ?? parsePrice(o.lowPrice) ?? priceSpecs(o).map((p) => parsePrice(p.price)).find((n) => n !== null) ?? null;
}

/** schema.org delivery time of an offer: deliveryLeadTime, or shippingDetails' handling + transit time. */
function offerLeadDays(o: Obj): number | null {
  const direct = leadFromQuantity(o.deliveryLeadTime);
  if (direct != null) return direct;
  const ship = (Array.isArray(o.shippingDetails) ? o.shippingDetails : [o.shippingDetails]).filter(isObj);
  for (const s of ship) {
    const t = isObj(s.deliveryTime) ? s.deliveryTime : null;
    if (!t) continue;
    const h = leadFromQuantity(t.handlingTime);
    const tr = leadFromQuantity(t.transitTime);
    if (h != null || tr != null) return (h ?? 0) + (tr ?? 0);
  }
  return null;
}

function fromJsonLd(html: string): ProductInfo | null {
  const products = jsonLdNodes(html).filter((n) => hasType(n, "Product") || hasType(n, "ProductGroup"));
  if (!products.length) return null;
  // Prefer the one that carries a price (a page can list related products too).
  const withPrice = products.find((p) => {
    const o = firstOffer(p.offers);
    return o && offerPrice(o) !== null;
  });
  const p = withPrice ?? products[0]!;
  const o = firstOffer(p.offers ?? (Array.isArray(p.hasVariant) ? (p.hasVariant.filter(isObj)[0]?.offers ?? undefined) : undefined));
  const spec = o ? priceSpecs(o)[0] : undefined;
  const vatRaw = spec?.valueAddedTaxIncluded ?? o?.valueAddedTaxIncluded;
  const vat = typeof vatRaw === "boolean" ? vatRaw : vatRaw === "true" ? true : vatRaw === "false" ? false : null;
  return {
    title: str(p.name),
    sku: str(p.sku) ?? str(p.mpn) ?? str(p.productID),
    gtin: str(p.gtin13) ?? str(p.gtin) ?? str(p.gtin12) ?? str(p.gtin8) ?? str(p.gtin14),
    brand: str(p.brand) ?? str(p.manufacturer),
    price: o ? offerPrice(o) : null,
    currency: str(o?.priceCurrency) ?? str(spec?.priceCurrency),
    vatIncluded: vat,
    availability: parseAvailability(str(o?.availability)),
    leadTimeDays: o ? offerLeadDays(o) : null,
    source: "jsonld",
  };
}

function itemprop(html: string, name: string): string | null {
  const re = new RegExp(`<[^>]+itemprop\\s*=\\s*["']${name}["'][^>]*>`, "i");
  const m = re.exec(html);
  if (!m) return null;
  const a = attrs(m[0]);
  if (a.content) return a.content.trim();
  if (a.href) return a.href;
  // <span itemprop="price">1.234,56</span>
  const after = html.slice(m.index + m[0].length, m.index + m[0].length + 200);
  return visibleText(after.split(/<\//)[0] ?? "") || null;
}

function fromMicrodata(html: string): ProductInfo | null {
  if (!/itemtype\s*=\s*["']https?:\/\/schema\.org\/Product["']/i.test(html)) return null;
  const price = parsePrice(itemprop(html, "price") ?? itemprop(html, "lowPrice"));
  return {
    title: itemprop(html, "name"),
    sku: itemprop(html, "sku") ?? itemprop(html, "mpn"),
    gtin: itemprop(html, "gtin13") ?? itemprop(html, "gtin"),
    brand: itemprop(html, "brand"),
    price,
    currency: itemprop(html, "priceCurrency"),
    vatIncluded: null,
    availability: parseAvailability(itemprop(html, "availability")),
    source: "microdata",
  };
}

function fromMeta(html: string): ProductInfo | null {
  const price = parsePrice(meta(html, "product:price:amount") ?? meta(html, "og:price:amount"));
  if (price === null) return null;
  return {
    title: meta(html, "og:title"),
    sku: meta(html, "product:retailer_item_id"),
    gtin: null,
    brand: meta(html, "product:brand"),
    price,
    currency: meta(html, "product:price:currency") ?? meta(html, "og:price:currency"),
    vatIncluded: null,
    availability: parseAvailability(meta(html, "product:availability") ?? meta(html, "og:availability")),
    source: "meta",
  };
}

/** The best structured product data on the page, or null when there is none. */
export function extractProduct(html: string): ProductInfo | null {
  const all = [fromJsonLd(html), fromMicrodata(html), fromMeta(html)].filter((x): x is ProductInfo => !!x);
  if (!all.length) return null;
  const best = all.find((x) => x.price !== null) ?? all[0]!;
  // Fill gaps from the others (e.g. JSON-LD without currency, meta with it).
  for (const o of all) {
    if (o === best) continue;
    for (const k of ["title", "sku", "gtin", "brand", "currency", "availability"] as const) {
      if (best[k] === null && o[k] !== null) (best as Record<string, unknown>)[k] = o[k];
    }
  }
  if (best.currency) best.currency = normalizeCurrency(best.currency);
  return best;
}

/**
 * Whether the page is about one product (true) or lists several (false), from
 * what it says about itself; null when it says nothing.
 */
export function isOneProduct(html: string): boolean | null {
  if (/^(?:og:)?product(?:\.item)?$/i.test(meta(html, "og:type")?.trim() ?? "")) return true;
  const nodes = jsonLdNodes(html);
  const products = nodes.filter((n) => hasType(n, "Product") || hasType(n, "ProductGroup"));
  // A product with its variants is one ProductGroup and more Products.
  if (products.length === 1 || products.some((n) => hasType(n, "ProductGroup"))) return true;
  if (products.length > 1 || nodes.some((n) => hasType(n, "CollectionPage") || hasType(n, "ItemList"))) return false;
  if (parsePrice(meta(html, "product:price:amount")) !== null) return true;
  // Several in microdata may be the product and its related ones.
  return html.match(/itemtype\s*=\s*["']https?:\/\/schema\.org\/Product["']/gi)?.length === 1 ? true : null;
}

export function normalizeCurrency(c: string): string {
  const v = fold(c).replace(/[^a-z€$]/g, "");
  if (v === "lei" || v === "ron" || v === "leu") return "RON";
  if (v === "€" || v === "eur" || v === "euro") return "EUR";
  if (v === "$" || v === "usd") return "USD";
  return c.trim().toUpperCase();
}

const VAT_INCL = /\b(cu tva|tva inclus|inclusiv tva|incl\.? tva|pret cu tva)\b/;
const VAT_EXCL = /\b(fara tva|exclusiv tva|excl\.? tva|pret fara tva|nu include tva)\b|\+ ?tva\b/;
const ON_REQUEST = /\b(pret la cerere|pretul la cerere|solicita (o )?oferta( de pret)?|cere (o )?oferta( de pret)?|pret: la cerere|contactati-ne pentru pret)\b/;
const LOGIN = /\b(autentifica-te pentru (a vedea )?pret|logheaza-te pentru (a vedea )?pret|preturile sunt vizibile (doar )?(dupa autentificare|pentru clientii)|pret vizibil (doar )?(dupa|pentru)|doar pentru (clienti|parteneri) (inregistrati|autentificati)|login to see (the )?price|autentificare pentru preturi)/;

export function pageSignals(html: string): PageSignals {
  const text = fold(visibleText(html));
  const incl = VAT_INCL.test(text);
  const excl = VAT_EXCL.test(text);
  return {
    vat: incl && excl ? "ambele" : incl ? "cu" : excl ? "fara" : null,
    priceOnRequest: ON_REQUEST.test(text),
    loginForPrice: LOGIN.test(text),
  };
}

/** A delivery time written on the page ("Livrare în 2-3 zile lucrătoare"), main content first. */
export function pageLeadTime(html: string): LeadTime | null {
  const main = /<main\b[\s\S]*?<\/main>/i.exec(html)?.[0];
  return (main ? parseLeadTime(visibleText(main)) : null) ?? parseLeadTime(visibleText(html.replace(/<(header|footer|nav)\b[\s\S]*?<\/\1>/gi, " ")));
}
