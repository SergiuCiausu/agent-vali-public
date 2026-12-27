/**
 * What a supplier's own pages say about it (find-providers): contact details,
 * company id, B2B, delivery to Romania, mentions of a product, brand or city.
 * Pure and regex-based, like the rest of the scout. These are the "checked by
 * the script" filters: nothing here comes from the model.
 */
import { absolute, decodeEntities, fold, sameHost, visibleText } from "./html.ts";
import { contentWords } from "./match.ts";

/** Marketplaces and directories, left out unless --allow-marketplaces. Hosts without "www.". */
export const MARKETPLACES = [
  "emag.ro", "olx.ro", "okazii.ro", "altex.ro", "compari.ro", "price.ro", "shopmania.ro", "cel.ro", "pricerunner.com",
  "amazon.com", "amazon.de", "amazon.it", "amazon.fr", "amazon.es", "amazon.pl", "amazon.nl", "amazon.se", "amazon.co.uk",
  "ebay.com", "ebay.de", "ebay.it", "ebay.fr", "alibaba.com", "aliexpress.com", "temu.com", "made-in-china.com", "globalsources.com",
  "allegro.pl", "kaufland.de", "kaufland.ro", "otto.de", "idealo.de", "geizhals.de", "heureka.cz", "arukereso.hu", "skroutz.gr",
  "europages.com", "europages.ro", "kompass.com", "listafirme.ro", "firme.info", "termene.ro", "risco.ro", "wlw.de", "tradeindia.com",
  "indiamart.com", "facebook.com", "linkedin.com", "instagram.com", "youtube.com", "wikipedia.org",
] as const;

export function hostOf(url: string): string | null {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** True for the host itself and its subdomains (shop.emag.ro). */
export function hostIn(host: string, list: readonly string[]): boolean {
  return list.some((d) => host === d || host.endsWith(`.${d}`));
}

export const isMarketplace = (host: string) => hostIn(host, MARKETPLACES);

const EMAIL_RE = /[a-z0-9][a-z0-9._%+-]{0,63}@[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)*\.[a-z]{2,24}/gi;
const NOT_EMAIL = /\.(png|jpe?g|gif|webp|svg|avif|css|js)$|@(\d+x|example\.|sentry|wixpress|domain\.)|^(noreply|no-reply|donotreply)@/i;

/**
 * Emails on the page: mailto links and plain text (also "x [at] y.ro").
 * The supplier's own domain first. At most 5.
 */
export function emailsIn(html: string, siteHost?: string | null): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(/href\s*=\s*["']mailto:([^"'?]+)/gi)) {
    const e = decodeEntities(decodeURIComponent(m[1]!)).trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e)) found.add(e);
  }
  const text = visibleText(html).replace(/\s*[[(]\s*(?:at|@)\s*[\])]\s*/gi, "@").replace(/\s*[[(]\s*(?:dot|punct)\s*[\])]\s*/gi, ".");
  for (const m of text.matchAll(EMAIL_RE)) found.add(m[0].toLowerCase());
  const list = [...found].filter((e) => !NOT_EMAIL.test(e));
  const own = (e: string) => !!siteHost && (e.endsWith(`@${siteHost}`) || e.endsWith(`.${siteHost}`));
  return list.sort((a, b) => Number(own(b)) - Number(own(a))).slice(0, 5);
}

/** Phone numbers: tel: links, then numbers written after a phone word. Digits only, with "+". At most 4. */
export function phonesIn(html: string): string[] {
  const found = new Set<string>();
  const add = (raw: string) => {
    let d = raw.replace(/[^\d+]/g, "");
    if (d.startsWith("00")) d = `+${d.slice(2)}`;
    if (/^0[237]\d{8}$/.test(d)) d = `+40${d.slice(1)}`; // Romanian national format
    const digits = d.replace(/\D/g, "");
    if (digits.length >= 9 && digits.length <= 15) found.add(d);
  };
  for (const m of html.matchAll(/href\s*=\s*["']tel:([^"']+)/gi)) add(decodeURIComponent(m[1]!));
  const text = visibleText(html);
  const word = String.raw`(?:tel(?:efon)?|phone|mobil|fax|gsm|telefono|telefon|tél|τηλ|тел)`;
  for (const m of text.matchAll(new RegExp(String.raw`\b${word}\.?\s*[:.]?\s*((?:\+|00)?\d[\d\s./()-]{7,18}\d)`, "giu"))) {
    if (/^fax/i.test(m[0])) continue;
    add(m[1]!);
  }
  return [...found].slice(0, 4);
}

/** EU VAT numbers by their national pattern (country prefix included). */
const VAT_RE = /\b(RO\d{2,10}|ATU\d{8}|BE[01]\d{9}|BG\d{9,10}|CY\d{8}[A-Z]|CZ\d{8,10}|DE\d{9}|DK\d{8}|EE\d{9}|EL\d{9}|ES[A-Z0-9]\d{7}[A-Z0-9]|FI\d{8}|FR[A-Z0-9]{2}\d{9}|HR\d{11}|HU\d{8}|IE\d{7}[A-Z]{1,2}|IT\d{11}|LT\d{9,12}|LU\d{8}|LV\d{11}|MT\d{8}|NL\d{9}B\d{2}|PL\d{10}|PT\d{9}|SE\d{12}|SI\d{8}|SK\d{10})\b/;

/**
 * The company's tax id: a Romanian CUI / CIF (with or without "RO"), else an
 * EU VAT number. Returned as written, without spaces ("RO12345678", "DE123456789").
 */
export function companyIdIn(html: string): string | null {
  const text = visibleText(html);
  const cui = /\b(?:C\.?\s?U\.?\s?I\.?|C\.?\s?I\.?\s?F\.?|cod(?:ul)? (?:unic de inregistrare|unic de înregistrare|fiscal|de identificare fiscala|de identificare fiscală))\s*[:.]?\s*(RO\s?)?(\d{2,10})\b/i.exec(text);
  if (cui) return `${cui[1] ? "RO" : ""}${cui[2]}`;
  const vat = VAT_RE.exec(text.replace(/\b([A-Z]{2,3})\s(?=\d)/g, "$1"));
  return vat ? vat[1]! : null;
}

/** Words that a supplier sells to companies, in the languages searched. Folded. */
const B2B_WORDS = [
  "b2b", "angro", "en-gros", "en gros", "persoane juridice", "cont firma", "cont de firma", "client firma", "clienti firme", "revanzator", "distribuitor autorizat", "pret distribuitor",
  "wholesale", "trade account", "business account", "trade customers", "reseller", "distributor",
  "grosshandel", "großhandel", "handler", "händler", "geschaftskunden", "geschäftskunden", "gewerbekunden", "fachhandel",
  "ingrosso", "rivenditori", "rivenditore", "partita iva", "hurtownia", "hurt", "dla firm", "nagyker", "viszontelado", "viszonteladó", "velkoobchod", "pro firmy", "velkoobchodni",
  "на едро", "търговци", "grossiste", "professionnels", "mayorista", "profesionales", "groothandel", "zakelijk",
];

export function b2bWordIn(text: string): string | null {
  const t = fold(text);
  for (const w of B2B_WORDS) {
    const f = fold(w);
    if (new RegExp(String.raw`(?:^|[^\p{L}])${f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^\p{L}])`, "u").test(t)) return w;
  }
  return null;
}

/** "Romania" in the languages searched. Folded. */
const ROMANIA = ["romania", "romaniei", "rumanien", "rumänien", "rumunia", "rumunsko", "rumunska", "romania", "roumanie", "rumania", "romenia", "roemenie", "roemenië", "romanien", "румъния", "ρουμανια", "ρουμανία", "rumunija", "rumunijo", "rumänien"];
/** Delivery to the whole EU, in the languages searched. Folded. */
const EU_DELIVERY = /\b(eu|europe|european union|europa|europaweit|eu-weit|ue|unia europejska|unione europea|union europeenne|evropska unie|europai unio|europese unie)\b/;
// \b doesn't see Cyrillic or Greek letters as word characters, hence the \p{L} lookbehinds.
const SHIP_WORDS = /(?<!\p{L})(livr|ship|deliver|versand|liefer|spedi|consegn|wysyl|wysył|dostaw|szallit|doprav|zasil|envoi|envio|verzend|bezorg|доставк|αποστολ)/u;

/**
 * Does the site deliver to Romania? "da" when Romania is named near a delivery
 * word (or the site is Romanian), "probabil" for EU-wide delivery, null when
 * the pages don't say.
 */
export function shipsToRomania(text: string, country: string): "da" | "probabil" | null {
  if (country === "ro") return "da";
  const t = fold(text);
  const near = (re: RegExp) => {
    for (const m of t.matchAll(new RegExp(SHIP_WORDS.source, "gu"))) {
      const around = t.slice(Math.max(0, m.index! - 160), m.index! + 160);
      if (re.test(around)) return true;
    }
    return false;
  };
  const ro = new RegExp(String.raw`(?<!\p{L})(${[...new Set(ROMANIA.map(fold))].join("|")})(?!\p{L})`, "u");
  if (near(ro)) return "da";
  if (near(EU_DELIVERY)) return "probabil";
  return null;
}

/**
 * Share of the query's words found in the text (0..1). Sizes are compared the
 * scout's way ("3x2,5" = "3x2.5").
 */
export function mentionShare(text: string, query: string): number {
  const words = contentWords(query);
  if (!words.length) return 0;
  const have = new Set(contentWords(text));
  return words.filter((w) => have.has(w)).length / words.length;
}

export function mentions(text: string, phrase: string): boolean {
  const f = fold(phrase).trim();
  if (!f) return false;
  const esc = f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(String.raw`(?:^|[^\p{L}\p{N}])${esc}(?:$|[^\p{L}\p{N}])`, "u").test(fold(text));
}

/** Contact, about, legal and delivery pages, by link text or address, in the languages searched. */
const INFO_LINK = /contact|kontakt|contatt|contacto|kapcsolat|kontakty|επικοινων|контакт|despre|about|uber-uns|über uns|chi siamo|o nas|rolunk|o nás|impressum|imprint|legal|termeni|conditii|agb|terms|livrare|shipping|delivery|versand|lieferung|spedizion|dostaw|szallitas|szállítás|doprava|livraison|envio|envío|verzend/i;

/**
 * Links to the site's contact / about / legal / delivery pages, on the same
 * host, contact first. At most `max`.
 */
export function infoLinks(html: string, base: string, max = 4): string[] {
  const out: Array<{ url: string; rank: number }> = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(m[1]!);
    const raw = href?.[1] ?? href?.[2] ?? href?.[3];
    if (!raw || /^(mailto|tel|javascript):|^#/i.test(raw)) continue;
    const url = absolute(decodeEntities(raw), base);
    if (!url || !sameHost(url, base)) continue;
    const label = `${visibleText(m[2]!)} ${url}`;
    if (!INFO_LINK.test(fold(label)) && !INFO_LINK.test(label)) continue;
    const key = url.replace(/#.*$/, "").replace(/\/$/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    const rank = /contact|kontakt|contatt|kapcsolat|impressum/i.test(label) ? 0 : /despre|about|uber|über|legal|termeni|agb|terms/i.test(label) ? 1 : 2;
    out.push({ url: key, rank });
  }
  return out
    .sort((a, b) => a.rank - b.rank)
    .slice(0, max)
    .map((x) => x.url);
}
