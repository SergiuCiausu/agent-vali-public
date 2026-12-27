/**
 * Which shop software a site runs, from its homepage HTML and headers
 * (web-scout-plan.md §2, method 1). Each platform has a public product
 * search we can call instead of scraping result pages.
 */
import { fold, meta } from "./html.ts";

export type Platform =
  | "shopify"
  | "woocommerce"
  | "magento"
  | "prestashop"
  | "opencart"
  | "gomag"
  | "merchantpro"
  | "shopware"
  | "wordpress"
  | "unknown";

type Rule = { platform: Exclude<Platform, "unknown">; html?: RegExp[]; header?: [string, RegExp][]; generator?: RegExp };

// Order matters: WooCommerce before plain WordPress.
const RULES: Rule[] = [
  { platform: "shopify", html: [/cdn\.shopify\.com/i, /Shopify\.theme/, /shopify-section/], header: [["x-shopid", /./], ["powered-by", /shopify/i]] },
  { platform: "woocommerce", html: [/wp-content\/plugins\/woocommerce/i, /\bwoocommerce\b/i, /wc-block-/] },
  { platform: "magento", html: [/Magento_[A-Z]\w+\//, /mage\/cookies/, /"Magento_Ui\//, /static\/version\d+\//], header: [["x-magento-tags", /./], ["x-magento-cache-debug", /./]] },
  { platform: "prestashop", html: [/var prestashop\s*=/i, /\/modules\/ps_\w+\//, /prestashop/i], generator: /prestashop/i, header: [["powered-by", /prestashop/i]] },
  { platform: "opencart", html: [/catalog\/view\/theme\//, /index\.php\?route=(product|common)\//] },
  { platform: "gomag", html: [/gomagcdn\.ro/i, /\bgomag\b/i] },
  { platform: "merchantpro", html: [/merchantpro/i] },
  { platform: "shopware", html: [/\bshopware\b/i], generator: /shopware/i },
  { platform: "wordpress", html: [/\/wp-content\//, /\/wp-includes\//], generator: /wordpress/i },
];

export type PlatformGuess = { platform: Platform; evidence: string[] };

export function detectPlatform(html: string, headers: Record<string, string> = {}): PlatformGuess {
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const generator = meta(html, "generator") ?? "";
  for (const r of RULES) {
    const evidence: string[] = [];
    for (const re of r.html ?? []) if (re.test(html)) evidence.push(`html ${re.source.slice(0, 40)}`);
    for (const [k, re] of r.header ?? []) if (h[k] && re.test(h[k]!)) evidence.push(`header ${k}`);
    if (r.generator && r.generator.test(generator)) evidence.push(`generator "${generator.slice(0, 40)}"`);
    if (evidence.length) return { platform: r.platform, evidence };
  }
  return { platform: "unknown", evidence: generator ? [`generator "${fold(generator).slice(0, 40)}"`] : [] };
}

/**
 * The platform's public JSON product search, if it has one we can call
 * with GET. `{q}` is the encoded query. Used by the profile to probe it.
 */
export function platformApi(platform: Platform, origin: string): { url: (q: string) => string; kind: string } | null {
  const enc = encodeURIComponent;
  switch (platform) {
    case "shopify":
      return { kind: "shopify suggest.json", url: (q) => `${origin}/search/suggest.json?q=${enc(q)}&resources[type]=product&resources[limit]=10` };
    case "woocommerce":
      return { kind: "woocommerce store api", url: (q) => `${origin}/wp-json/wc/store/v1/products?search=${enc(q)}&per_page=10` };
    case "magento":
      return {
        kind: "magento graphql",
        url: (q) =>
          `${origin}/graphql?query=${enc(`{products(search:${JSON.stringify(q)},pageSize:10){items{name sku url_key price_range{minimum_price{final_price{value currency}}}}}}`)}`,
      };
    default:
      return null;
  }
}

export type ApiHit = { title: string; url: string | null; price: number | null; currency: string | null; sku: string | null };

/** Reads a platform API response into hits; null when it isn't what we expected. */
export function parseApiResponse(platform: Platform, origin: string, body: string): ApiHit[] | null {
  let j: unknown;
  try {
    j = JSON.parse(body);
  } catch {
    return null;
  }
  const num = (x: unknown) => (typeof x === "number" ? x : typeof x === "string" && x.trim() && Number.isFinite(Number(x)) ? Number(x) : null);
  if (platform === "shopify") {
    const products = (j as { resources?: { results?: { products?: unknown[] } } })?.resources?.results?.products;
    if (!Array.isArray(products)) return null;
    return products.map((p) => {
      const o = p as Record<string, unknown>;
      return { title: String(o.title ?? ""), url: o.url ? new URL(String(o.url), origin).toString() : null, price: num(o.price), currency: null, sku: null };
    });
  }
  if (platform === "woocommerce") {
    if (!Array.isArray(j)) return null;
    return j.map((p) => {
      const o = p as Record<string, unknown>;
      const prices = (o.prices ?? {}) as Record<string, unknown>;
      // Store API prices are integers in minor units.
      const minor = num(prices.currency_minor_unit) ?? 2;
      const raw = num(prices.price);
      return {
        title: String(o.name ?? ""),
        url: typeof o.permalink === "string" ? o.permalink : null,
        price: raw === null ? null : raw / 10 ** minor,
        currency: typeof prices.currency_code === "string" ? prices.currency_code : null,
        sku: typeof o.sku === "string" && o.sku ? o.sku : null,
      };
    });
  }
  if (platform === "magento") {
    const items = (j as { data?: { products?: { items?: unknown[] } } })?.data?.products?.items;
    if (!Array.isArray(items)) return null;
    return items.map((p) => {
      const o = p as Record<string, unknown>;
      const fp = ((o.price_range as Record<string, Record<string, Record<string, unknown>>> | undefined)?.minimum_price?.final_price ?? {}) as Record<string, unknown>;
      return {
        title: String(o.name ?? ""),
        url: o.url_key ? `${origin}/${String(o.url_key)}.html` : null,
        price: num(fp.value),
        currency: typeof fp.currency === "string" ? fp.currency : null,
        sku: typeof o.sku === "string" ? o.sku : null,
      };
    });
  }
  return null;
}
