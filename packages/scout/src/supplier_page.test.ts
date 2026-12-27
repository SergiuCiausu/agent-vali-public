import { describe, expect, it } from "vitest";
import { b2bWordIn, companyIdIn, emailsIn, hostOf, infoLinks, isMarketplace, mentions, mentionShare, phonesIn, shipsToRomania } from "./supplier_page.ts";

describe("emailsIn", () => {
  it("reads mailto links and text, own domain first, no image names", () => {
    const html = `<p>Scrie-ne: office [at] gmail.com</p><a href="mailto:vanzari@electro.ro?subject=x">vanzari</a><img src="logo@2x.png"> contact@electro.ro`;
    expect(emailsIn(html, "electro.ro")).toEqual(["vanzari@electro.ro", "contact@electro.ro", "office@gmail.com"]);
  });
  it("drops noreply addresses", () => {
    expect(emailsIn("noreply@shop.de info@shop.de")).toEqual(["info@shop.de"]);
  });
});

describe("phonesIn", () => {
  it("normalises Romanian numbers and skips fax", () => {
    const html = `<a href="tel:0722 123 456">sună</a> Telefon: 021-312.45.67 Fax: 021 312 45 68`;
    expect(phonesIn(html)).toEqual(["+40722123456", "+40213124567"]);
  });
  it("keeps international numbers", () => {
    expect(phonesIn("Tel.: +49 89 1234 5678")).toEqual(["+498912345678"]);
  });
});

describe("companyIdIn", () => {
  it("reads a Romanian CUI with or without RO", () => {
    expect(companyIdIn("<footer>S.C. Electro SRL, CUI: RO 12345678, J40/1/2000</footer>")).toBe("RO12345678");
    expect(companyIdIn("Cod fiscal 9876543")).toBe("9876543");
  });
  it("reads an EU VAT number", () => {
    expect(companyIdIn("USt-IdNr.: DE 123456789")).toBe("DE123456789");
    expect(companyIdIn("P.IVA IT12345678901")).toBe("IT12345678901");
    expect(companyIdIn("nimic aici")).toBeNull();
  });
});

describe("b2bWordIn", () => {
  it("finds B2B words in several languages", () => {
    expect(b2bWordIn("Vânzări angro și en-gros")).toBe("angro");
    expect(b2bWordIn("Ihr Großhandel für Elektro")).toBe("großhandel");
    expect(b2bWordIn("Oferte pentru persoane juridice")).toBe("persoane juridice");
    expect(b2bWordIn("Cumpără online, livrare rapidă")).toBeNull();
  });
  it("doesn't match inside other words", () => {
    expect(b2bWordIn("hurtigruten")).toBeNull();
  });
});

describe("shipsToRomania", () => {
  it("is yes for Romanian sites", () => expect(shipsToRomania("orice", "ro")).toBe("da"));
  it("finds Romania named near a delivery word", () => {
    expect(shipsToRomania("Wir liefern auch nach Rumänien und Bulgarien.", "de")).toBe("da");
    expect(shipsToRomania("Доставка до Румъния за 2 дни", "bg")).toBe("da");
  });
  it("is probable for EU-wide delivery", () => {
    expect(shipsToRomania("Versand europaweit in 3-5 Tagen", "de")).toBe("probabil");
  });
  it("is unknown when the pages don't say", () => {
    expect(shipsToRomania("Rumänien ist schön. Wir haben Kabel.", "de")).toBeNull();
  });
});

describe("mentions", () => {
  it("compares sizes the scout's way", () => {
    expect(mentionShare("Cablu NYY-J 3x2.5 mm2, rola 100 m", "cablu NYY-J 3x2,5")).toBe(1);
    expect(mentionShare("Cablu NYY-J 3x1.5", "cablu NYY-J 3x2,5")).toBeLessThan(1);
  });
  it("matches whole words, without diacritics", () => {
    expect(mentions("Distribuitor oficial Schneider Electric", "schneider")).toBe(true);
    expect(mentions("Brașov, str. Lungă", "Brasov")).toBe(true);
    expect(mentions("abbott", "abb")).toBe(false);
  });
});

describe("infoLinks", () => {
  it("returns contact first, same host only", () => {
    const html = `<a href="/livrare">Livrare</a><a href="https://other.ro/contact">x</a><a href="/despre-noi">Despre noi</a><a href="/contact#form">Contact</a><a href="/produse">Produse</a><a href="mailto:a@b.ro">contact</a>`;
    expect(infoLinks(html, "https://www.electro.ro/")).toEqual(["https://www.electro.ro/contact", "https://www.electro.ro/despre-noi", "https://www.electro.ro/livrare"]);
  });
});

describe("hosts", () => {
  it("normalises and spots marketplaces, subdomains included", () => {
    expect(hostOf("www.Electro.ro/x")).toBe("electro.ro");
    expect(isMarketplace("marketplace.emag.ro")).toBe(true);
    expect(isMarketplace("electro.ro")).toBe(false);
  });
});
