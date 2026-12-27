/**
 * A product found on a supplier's site, and reading one product page into
 * it (web-scout-plan.md §2 "Reading a product page"): structured data first,
 * then the optional AI reader for pages without it.
 */
import { extractProduct, pageLeadTime, pageSignals, type Availability, type PageSignals } from "./extract.ts";
import type { Fetcher } from "./fetcher.ts";
import { canonSizes, fold } from "./html.ts";
import type { PageReader } from "./ai.ts";
import { parsePack, type PackUnit } from "./units.ts";

/** "catalog": a supplier catalog adapter (packages/scout/src/adapters), its own search or the saved catalog. */
export type StrategyName = "platform_api" | "site_search" | "sitemap" | "web_search" | "catalog";

/** Something a strategy points at, before its page is read. */
export type Candidate = {
  url: string;
  title: string | null;
  strategy: StrategyName;
  /** From a platform API: already known without opening the page. */
  price?: number | null;
  currency?: string | null;
  sku?: string | null;
};

export type Find = {
  url: string;
  title: string | null;
  sku: string | null;
  gtin: string | null;
  brand: string | null;
  price: number | null;
  currency: string | null;
  /** true = with VAT, false = without, null = unknown. */
  vatIncluded: boolean | null;
  vatFrom: "data" | "page" | "site" | null;
  availability: Availability;
  /** Delivery time in calendar days (upper bound), when the site says; null/absent = not said. */
  leadTimeDays?: number | null;
  /** The site's own words for it ("Livrare în 2-3 zile lucrătoare", "în stoc"). */
  leadTimeText?: string | null;
  packQty: number | null;
  packUnit: PackUnit | null;
  extractedBy: "jsonld" | "microdata" | "meta" | "platform_api" | "ai" | null;
  strategy: StrategyName;
  /** How many of the query's words are in the title / URL (W2 does the real matching). */
  queryHits: number;
  signals: PageSignals;
  error: string | null;
};

export function queryWords(q: string): string[] {
  return [...new Set(canonSizes(fold(q)).split(/[^a-z0-9]+/).filter((w) => w.length >= 2))];
}

export function hitsIn(words: string[], ...texts: (string | null | undefined)[]): number {
  const hay = canonSizes(fold(texts.filter(Boolean).join(" "))).replace(/[^a-z0-9]+/g, " ");
  const tokens = new Set(hay.split(" "));
  return words.filter((w) => tokens.has(w) || hay.includes(w)).length;
}

function slugText(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname).replace(/[-_/.]+/g, " ");
  } catch {
    return url;
  }
}

function vatFromSignals(s: PageSignals): boolean | null {
  return s.vat === "cu" ? true : s.vat === "fara" ? false : null;
}

export type ReadOptions = {
  query: string;
  reader?: PageReader | null;
  /** The site's usual VAT wording, from its profile. */
  siteVat?: boolean | null;
};

export async function readProductPage(fetcher: Fetcher, c: Candidate, o: ReadOptions): Promise<Find> {
  const words = queryWords(o.query);
  const base: Find = {
    url: c.url,
    title: c.title,
    sku: c.sku ?? null,
    gtin: null,
    brand: null,
    price: c.price ?? null,
    currency: c.currency ?? null,
    vatIncluded: null,
    vatFrom: null,
    availability: null,
    packQty: null,
    packUnit: null,
    extractedBy: c.price != null ? "platform_api" : null,
    strategy: c.strategy,
    queryHits: hitsIn(words, c.title, slugText(c.url)),
    signals: { vat: null, priceOnRequest: false, loginForPrice: false },
    error: null,
  };

  const r = await fetcher.get(c.url);
  if (r.status !== 200) {
    base.error = r.error ?? `HTTP ${r.status}`;
    return finish(base, o);
  }
  base.url = r.finalUrl;
  base.signals = pageSignals(r.text);
  const written = pageLeadTime(r.text);
  if (written) {
    base.leadTimeDays = written.days;
    base.leadTimeText = written.text;
  }
  const info = extractProduct(r.text);
  if (info) {
    base.title = info.title ?? base.title;
    base.sku = info.sku ?? base.sku;
    base.gtin = info.gtin;
    base.brand = info.brand;
    base.availability = info.availability;
    if (info.leadTimeDays != null) base.leadTimeDays = info.leadTimeDays;
    if (info.price != null) {
      base.price = info.price;
      base.currency = info.currency ?? base.currency;
      base.extractedBy = info.source;
    }
    if (info.vatIncluded != null) {
      base.vatIncluded = info.vatIncluded;
      base.vatFrom = "data";
    }
  }

  // No structured price: ask the AI reader, if there is one.
  if (base.price == null && o.reader) {
    try {
      const ai = await o.reader.readProduct({ url: base.url, html: r.text, query: o.query });
      if (ai && ai.isProductPage) {
        base.title = ai.title ?? base.title;
        base.sku = ai.sku ?? base.sku;
        base.brand = ai.brand ?? base.brand;
        base.availability = ai.availability ?? base.availability;
        if (base.leadTimeDays == null && ai.leadTimeDays != null) {
          base.leadTimeDays = ai.leadTimeDays;
          base.leadTimeText = ai.leadTimeText ?? null;
        }
        if (ai.price != null) {
          base.price = ai.price;
          base.currency = ai.currency ?? base.currency;
          base.extractedBy = "ai";
        }
        if (base.vatIncluded == null && ai.vatIncluded != null) {
          base.vatIncluded = ai.vatIncluded;
          base.vatFrom = "page";
        }
        if (ai.packText && !parsePack(base.title)) base.title = `${base.title ?? ""} (${ai.packText})`.trim();
      } else if (ai && !ai.isProductPage) {
        base.error = "nu e o pagină de produs";
      }
    } catch (e) {
      base.error = `citire AI: ${e instanceof Error ? e.message.slice(0, 120) : String(e)}`;
    }
  }
  return finish(base, o);
}

function finish(f: Find, o: ReadOptions): Find {
  if (f.vatIncluded == null) {
    const page = vatFromSignals(f.signals);
    if (page != null) {
      f.vatIncluded = page;
      f.vatFrom = "page";
    } else if (o.siteVat != null) {
      f.vatIncluded = o.siteVat;
      f.vatFrom = "site";
    }
  }
  const pack = parsePack(f.title);
  if (pack) {
    f.packQty = pack.qty;
    f.packUnit = pack.unit;
  }
  f.queryHits = Math.max(f.queryHits, hitsIn(queryWords(o.query), f.title, f.sku));
  if (f.price == null && !f.error) f.error = f.signals.loginForPrice ? "preț doar după autentificare" : f.signals.priceOnRequest ? "preț la cerere" : "fără preț pe pagină";
  return f;
}
