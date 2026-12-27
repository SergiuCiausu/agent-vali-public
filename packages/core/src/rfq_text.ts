/**
 * Request-for-price texts per channel (plan.md §5 stage 1, step 4). The email
 * template is the fallback when Claude's draft isn't available; the call
 * script and the WhatsApp text are always from here. D12: the app never
 * claims a call or message happened, it only prepares them.
 */
import { componentText, type NeedComponent, type NeedKind } from "./need_items";

/** The product found on this supplier's own site for the piece (web scout). */
export type RfqFound = {
  title: string | null;
  sku: string | null;
  url: string;
  equivalent: boolean;
  /** Who found it: "Caută pe site-uri", the user by hand, or the user from this piece's search results. */
  source?: "scout" | "manual" | "picked";
};

/** Login sessions and one-time codes some shops put in the address: useless later, and not for others to see. */
const SESSION_PARAM = /^(?:phpsessid|jsessionid|aspsessionid\w*|oscsid|zenid|xtcsid|sessionid|session_id|csrf_token|_token|access_token|auth_token)$/i;
const isSession = (pair: string) => {
  const [name = "", value = ""] = pair.split("=");
  return SESSION_PARAM.test(name) || (/^sid$/i.test(name) && value.length >= 16);
};

/**
 * A product page's link, pasted by the user or read from a site: http(s), no
 * spaces, at most 2000 chars, no user name or password in it; null when it
 * isn't one. Comes back without the login session, otherwise as it was.
 */
export function cleanProductUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s || s.length > 2000 || /\s/.test(s)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || !u.hostname.includes(".") || u.username || u.password) return null;
    const session = /;jsessionid=[^/?#]*/i;
    if (session.test(u.pathname)) u.pathname = u.pathname.replace(session, "");
    // Not through searchParams, which would write the rest differently.
    const pairs = u.search.slice(1).split("&");
    const kept = pairs.filter((p) => !isSession(p));
    if (kept.length < pairs.length) u.search = kept.join("&");
    return u.toString();
  } catch {
    return null;
  }
}

/** The link is on the supplier's own site (subdomains count); true when the site isn't known. */
export function onSupplierSite(website: string | null, url: string): boolean {
  if (!website) return true;
  try {
    const host = (h: string) => h.toLowerCase().replace(/^www\./, "");
    const site = host(new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`).hostname);
    const got = host(new URL(url).hostname);
    return got === site || got.endsWith(`.${site}`) || site.endsWith(`.${got}`);
  } catch {
    return false;
  }
}

export type RfqItem = {
  description: string;
  qty: number | null;
  unit: string | null;
  specs: string | null;
  found?: RfqFound | null;
  /** An equipment is asked for as a whole: its composition, one price (need_items.ts). */
  kind?: NeedKind | null;
  components?: NeedComponent[];
};

export type RfqContext = {
  supplierName: string;
  contactPerson: string | null;
  items: RfqItem[];
  senderName: string;
  deliveryPlace: string | null;
  replyByText: string | null; // already formatted, e.g. "joi, 27 noiembrie"
  /**
   * "details": the email asks what the supplier needs to know for an offer ("Cere detalii întâi", chosen on
   * the card). Missing or "price": the short request every new draft starts with.
   */
  ask?: RfqAsk | null;
  /** Which wording of the short request (0 to RFQ_VARIANTS - 1); the first when missing. */
  variant?: number;
};

export type RfqAsk = "details" | "price";

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** "Pompă 3 kW – 2 buc (inox)": a position without number, question or link. */
export function itemText(it: Pick<RfqItem, "description" | "qty" | "unit" | "specs" | "kind">): string {
  const qty = it.qty !== null ? ` – ${formatQty(it.qty)} ${it.unit ?? "buc"}` : "";
  return `${it.description}${qty}${it.specs ? ` (${it.specs})` : ""}${it.kind === "equipment" ? " – echipament complet" : ""}`;
}

function itemLine(it: RfqItem, i: number, ask = true): string {
  const qty = it.qty !== null ? ` – ${formatQty(it.qty)} ${it.unit ?? "buc"}` : "";
  const specs = it.specs ? ` (${it.specs})` : "";
  const equipment = it.kind === "equipment";
  const lines = [`${i + 1}. ${it.description}${qty}${specs}${equipment ? " – echipament complet" : ""}`];
  if (equipment) {
    const parts = it.components ?? [];
    if (parts.length) lines.push(`   Componență: ${parts.map((c, k) => `${LETTERS[k] ?? k + 1}) ${componentText(c)}`).join("; ")}`);
    // The equipment loop (clarify.ts): first what the supplier needs from the client, unless it can price it already.
    if (ask) lines.push("   Ce informații vă trebuie de la client pentru o ofertă completă? Dacă aveți deja tot ce vă trebuie, vă rugăm direct un singur preț pentru echipamentul complet.");
  }
  if (it.found) lines.push(`   ${foundLine(it.found)}`);
  return lines.join("\n");
}

/** "Pe site-ul dvs.: <produs>, cod <sku>: <link>" */
export function foundLine(f: RfqFound): string {
  const name = [f.title?.trim(), f.sku ? `cod ${f.sku.trim()}` : null].filter(Boolean).join(", ");
  return `${f.equivalent ? "Echivalent găsit pe site-ul dvs." : "Pe site-ul dvs."}: ${name || "produsul"} – ${f.url}`;
}

function formatQty(n: number): string {
  return Number.isInteger(n) ? String(n) : String(n).replace(".", ",");
}

export function greeting(contactPerson: string | null): string {
  return contactPerson ? `Bună ziua, ${contactPerson.split(/\s+/)[0]},` : "Bună ziua,";
}

export function rfqSubject(items: RfqItem[]): string {
  const first = items[0]?.description ?? "produse";
  const more = items.length > 1 ? ` și încă ${items.length - 1} ${items.length - 1 === 1 ? "produs" : "produse"}` : "";
  return `Cerere de ofertă: ${first}${more}`.slice(0, 150);
}

/** "Cere detalii întâi": what the supplier needs to know, for every position; a price straight away saves a round. */
function detailsEmail(c: RfqContext): { subject: string; body: string } {
  const one = c.items.length === 1;
  const lines = [
    greeting(c.contactPerson),
    "",
    `Pregătim o comandă și am dori o ofertă de la dvs. pentru:`,
    "",
    ...c.items.map((it, i) => itemLine(it, i, false)),
    "",
    `Ce detalii vă trebuie ca să ne puteți face o ofertă${one ? "" : " pentru fiecare poziție"}? Scrieți-ne tot ce aveți nevoie să știți și revenim cu răspunsurile.`,
    "Dacă aveți deja tot ce vă trebuie, vă rugăm să ne transmiteți direct oferta: prețul (cu sau fără TVA), termenul de livrare, costul transportului și valabilitatea.",
    ...(c.deliveryPlace ? [`Livrarea ar fi la ${c.deliveryPlace}.`] : []),
    ...(c.replyByText ? [`Ne-ar ajuta un răspuns până ${c.replyByText}.`] : []),
    "",
    "Mulțumim,",
    c.senderName,
  ];
  return { subject: rfqSubject(c.items), body: lines.join("\n") };
}

/**
 * The user's own wording ("Bună ziua! / Vă rog oferta pentru … / Mulțumesc! O zi frumoasă!") and
 * variations of it, so suppliers don't all get the same text. Written here, not by Claude: nothing
 * can be added to it or go missing from it.
 */
const HELLO = ["Bună ziua!", "Bună ziua,", "Vă salut!"];
const ASK = [
  "Vă rog oferta pentru",
  "Vă rog să îmi trimiteți oferta pentru",
  "Aș dori o ofertă pentru",
  "Vă rog o ofertă de preț pentru",
  "Am nevoie de o ofertă pentru",
  "Vă rog să îmi faceți o ofertă pentru",
];
const BYE = [
  "Mulțumesc! O zi frumoasă!",
  "Vă mulțumesc! O zi frumoasă!",
  "Mulțumesc mult! O zi bună!",
  "Mulțumesc anticipat! O zi frumoasă!",
  "Mulțumesc! Să aveți o zi frumoasă!",
];
export const RFQ_VARIANTS = HELLO.length * ASK.length * BYE.length;

/** A wording for a new request: not one another request of the opportunity already has (`random`: 0 to 1). */
export function pickVariant(used: readonly (number | undefined)[], random: number): number {
  const taken = new Set(used);
  const start = Math.min(RFQ_VARIANTS - 1, Math.max(0, Math.floor(random * RFQ_VARIANTS)));
  for (let k = 0; k < RFQ_VARIANTS; k++) if (!taken.has((start + k) % RFQ_VARIANTS)) return (start + k) % RFQ_VARIANTS;
  return start;
}

/**
 * What is asked for, in one line: the supplier's own product code when the user picked the product on its
 * site; otherwise the piece as the client gave it (its code is in there), with what the scout found after it.
 */
function askLine(it: RfqItem): string {
  const f = it.found;
  const code = f?.sku?.trim();
  const qty = it.qty !== null ? ` – ${formatQty(it.qty)} ${it.unit ?? "buc"}` : "";
  if (code && !f!.equivalent && (f!.source === "picked" || f!.source === "manual")) return `${code}${qty}`;
  const parts = it.components ?? [];
  return [
    `${itemText(it)}${f ? ` – ${f.equivalent ? "echivalent pe site-ul dvs." : "pe site-ul dvs."}: ${code ? `cod ${code}, ` : ""}${f.url}` : ""}`,
    ...(it.kind === "equipment" && parts.length ? [`   Componență: ${parts.map((c, k) => `${LETTERS[k] ?? k + 1}) ${componentText(c)}`).join("; ")}`] : []),
  ].join("\n");
}

function shortRequest(c: RfqContext): string {
  const n = Math.abs(Math.trunc(c.variant ?? 0)) % RFQ_VARIANTS;
  const ask = ASK[Math.floor(n / HELLO.length) % ASK.length]!;
  const what = c.items.length === 1 ? `${ask} ${askLine(c.items[0]!)}` : [`${ask}:`, "", ...c.items.map((it, i) => `${i + 1}. ${askLine(it)}`)].join("\n");
  return [HELLO[n % HELLO.length]!, "", what, "", BYE[Math.floor(n / (HELLO.length * ASK.length))]!].join("\n");
}

export function rfqEmailTemplate(c: RfqContext): { subject: string; body: string } {
  if (c.ask === "details") return detailsEmail(c);
  return { subject: rfqSubject(c.items), body: shortRequest(c) };
}

/** What to say on the phone, short enough to read once. */
export function callScript(c: RfqContext): string {
  return [
    `Bună ziua, sunt ${c.senderName}. Aș vrea o ofertă de preț pentru:`,
    ...c.items.map((it, i) => itemLine(it, i)),
    "Întrebați: preț unitar, termen de livrare, transport, valabilitatea ofertei.",
    "Cereți să trimită oferta și pe email, dacă se poate.",
  ].join("\n");
}

/** The WhatsApp text: the same request. */
export function messageText(c: RfqContext): string {
  return shortRequest(c);
}

/** https://wa.me/<digits>?text=…, or null when the number isn't usable. */
export function waLink(phone: string | null, text: string): string | null {
  const digits = phone?.replace(/\D/g, "") ?? "";
  if (digits.length < 8 || digits.length > 15) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** A web search for the piece on the supplier's own site (step 4, "web"). */
export function siteSearchLink(website: string | null, item: RfqItem): string {
  let site = "";
  if (website) {
    try {
      site = ` site:${new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`).hostname.replace(/^www\./, "")}`;
    } catch {
      site = "";
    }
  }
  return `https://www.google.com/search?q=${encodeURIComponent(`${item.description}${site}`)}`;
}
