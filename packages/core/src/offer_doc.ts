/**
 * The client offer as data, its template email and file name (plan.md §5
 * stage 3). Money and dates arrive already formatted. The PDF is in
 * offer_template.ts (pdfkit, Node only).
 */

export type Company = {
  name: string;
  /** As in "Alfa Tehnic va prezinta oferta"; the name without SRL when empty. */
  shortName?: string | null;
  cui: string | null;
  regCom: string | null;
  address: string | null;
  phone: string | null;
  mobile?: string | null;
  email: string | null;
  website: string | null;
  bank: string | null;
  iban: string | null;
  /** M9: suppliers deliver here by default; the address when empty. */
  deliveryAddress?: string | null;
};

/** What the offer PDF prints about the company, so what it can't go without. */
export function companyMissing(c: Company | null): string[] {
  const need: Array<[keyof Company, string]> = [
    ["name", "numele firmei"], ["cui", "CUI"], ["regCom", "Nr. Reg. Com."], ["bank", "banca"], ["iban", "IBAN"], ["phone", "telefonul"], ["email", "emailul"], ["website", "site-ul"],
  ];
  return need.filter(([k]) => !c?.[k]?.trim()).map(([, text]) => text);
}

const LEGAL = /[\s,]+(s\.?\s?r\.?\s?l\.?(-d\.?)?|s\.?\s?a\.?|s\.?\s?c\.?\s?s\.?|p\.?\s?f\.?\s?a\.?|gmbh|ltd\.?)\s*$/i;
/** "SC Mondial S.A." → "Mondial" */
export const shortFirm = (name: string) => name.replace(/\s+/g, " ").trim().replace(/^s\.?c\.?\s+(?=\S)/i, "").replace(LEGAL, "").trim() || name.trim();

/** The file name's subject when nobody wrote one: "Manometru", "Senzor, traductor, encoder". */
export function defaultTopic(descriptions: string[]): string {
  const words = [...new Set(descriptions.map((d) => d.match(/\p{L}{3,}/u)?.[0]?.toLowerCase()).filter((w): w is string => !!w))].slice(0, 4).join(", ");
  return words ? words[0]!.toUpperCase() + words.slice(1) : "Oferta";
}

/** "ACME 06.08.2026 - Encodere, limitatori.pdf"; plain letters, because it travels by email. `day`: "YYYY-MM-DD". */
export function offerFileName(client: string, day: string, topic: string): string {
  const safe = (s: string, n: number) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9 .,&+()-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n).trim();
  return `${safe(shortFirm(client).toUpperCase(), 60) || "CLIENT"} ${day.split("-").reverse().join(".")} - ${safe(topic, 80).replace(/[ .]+$/, "") || "Oferta"}.pdf`;
}

export type OfferDoc = {
  number: string;
  dateText: string;
  validUntilText: string;
  client: string;
  contact: string | null;
  lines: Array<{ description: string; qty: string; unit: string; unitText: string; totalText: string; leadTimeText?: string | null }>;
  transportText: string | null;
  /** "5%: -10,00 lei" */
  discountText?: string | null;
  netText: string;
  vatPct: number;
  vatText: string;
  grossText: string;
  leadTimeText: string | null;
  paymentTerms: string;
  notes: string | null;
  seller: { name: string; email: string; phone: string | null };
};

/** The email when Claude isn't available, and the base Claude rewrites. */
export function offerEmailTemplate(d: OfferDoc, company: string): { subject: string; body: string } {
  const greeting = d.contact ? `Bună ziua, ${d.contact.split(/\s+/)[0]},` : "Bună ziua,";
  const lines = d.lines.map((l) => `- ${l.description}: ${l.qty} ${l.unit} × ${l.unitText} = ${l.totalText}${l.leadTimeText ? ` (termen de livrare: ${l.leadTimeText})` : ""}`).join("\n");
  return {
    subject: `Ofertă ${d.number}${company ? ` · ${company}` : ""}`,
    body: [
      greeting,
      "",
      `Vă transmitem oferta noastră pentru ${d.client}:`,
      "",
      lines,
      ...(d.transportText ? [`- Transport: ${d.transportText}`] : []),
      ...(d.discountText ? [`- Discount ${d.discountText}`] : []),
      "",
      `Total fără TVA: ${d.netText}`,
      `TVA ${d.vatPct}%: ${d.vatText}`,
      `Total cu TVA: ${d.grossText}`,
      "",
      ...(d.leadTimeText ? [`Termen de livrare: ${d.leadTimeText}.`] : []),
      `Oferta este valabilă până ${d.validUntilText}.`,
      `Modalitate de plată: ${d.paymentTerms}`,
      "",
      "Detaliile sunt în PDF-ul atașat. Vă stăm la dispoziție pentru orice întrebare.",
      "",
      "Cu stimă,",
      d.seller.name,
      ...(company ? [company] : []),
      ...(d.seller.phone ? [d.seller.phone] : []),
      d.seller.email,
    ].join("\n"),
  };
}
