import { describe, expect, it } from "vitest";
import { companyMissing, defaultTopic, offerEmailTemplate, offerFileName, shortFirm, type OfferDoc } from "./offer_doc";

const company = { name: "Alfa Tehnic SRL", cui: "RO123", regCom: "J40/1/2020", address: "Str. Fabricii 1, București", phone: "0300 000 000", email: "office@alfa-tehnic.example.com", website: "www.alfa-tehnic.example.com", bank: "Banca Test", iban: "RO00TEST0000000000000000" };
const doc: OfferDoc = {
  number: "1406-v2",
  dateText: "21 noiembrie 2026",
  validUntilText: "6 decembrie 2026",
  client: "Fabrica de Pâine Ploiești",
  contact: "Ștefan Ionescu",
  lines: Array.from({ length: 40 }, (_, i) => ({ description: `Pompă submersibilă ${i + 1}, 5 kW, oțel inoxidabil`, qty: "2", unit: "buc", unitText: "1.200,00 lei", totalText: "2.400,00 lei" })),
  transportText: "150,00 lei",
  netText: "96.150,00 lei",
  vatPct: 21,
  vatText: "20.191,50 lei",
  grossText: "116.341,50 lei",
  leadTimeText: "10 zile lucrătoare",
  paymentTerms: "OP la 30 zile.",
  notes: null,
  seller: { name: "Ana Pop", email: "ana@alfa-tehnic.example.com", phone: null },
};

describe("offer document", () => {
  it("lists what the PDF still needs from the company", () => {
    expect(companyMissing(company)).toEqual([]);
    expect(companyMissing({ ...company, cui: " ", iban: null, address: null })).toEqual(["CUI", "IBAN"]);
    expect(companyMissing(null)).toHaveLength(8);
  });
  it("writes the template email with the totals and the first name", () => {
    const e = offerEmailTemplate(doc, company.name);
    expect(e.subject).toBe("Ofertă 1406-v2 · Alfa Tehnic SRL");
    expect(e.body.startsWith("Bună ziua, Ștefan,")).toBe(true);
    expect(e.body).toContain("Total cu TVA: 116.341,50 lei");
    expect(e.body).toContain("Modalitate de plată: OP la 30 zile.");
  });
  it("names the file as the firm does", () => {
    expect(offerFileName("Acme S.A.", "2026-08-06", "Encodere, limitatori")).toBe("ACME 06.08.2026 - Encodere, limitatori.pdf");
    expect(offerFileName("SC Fabrica de Pâine Ploiești S.R.L.", "2026-10-01", 'Țevi 1/2" ..')).toBe("FABRICA DE PAINE PLOIESTI 01.10.2026 - Tevi 1 2.pdf");
    expect(offerFileName("///", "2026-10-01", "???")).toBe("CLIENT 01.10.2026 - Oferta.pdf");
    expect(shortFirm("ALFA TEHNIC SRL")).toBe("ALFA TEHNIC");
    expect(defaultTopic(["MANOMETRU RADIAL G1/2", "Manometru D100", "2 x Țeavă"])).toBe("Manometru, țeavă");
    expect(defaultTopic(["12"])).toBe("Oferta");
  });
});
