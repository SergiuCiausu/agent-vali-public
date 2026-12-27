import { describe, expect, it } from "vitest";
import { chunkForSpeech, firstClause, needsDe, numberWords, sayRo } from "./voice_say";

describe("numberWords", () => {
  it.each([
    [0, "m", "zero"],
    [1, "m", "unu"],
    [1, "f", "una"],
    [2, "m", "doi"],
    [2, "f", "două"],
    [2, "n", "două"],
    [12, "m", "doisprezece"],
    [12, "f", "douăsprezece"],
    [14, "m", "paisprezece"],
    [21, "m", "douăzeci și unu"],
    [21, "f", "douăzeci și una"],
    [22, "f", "douăzeci și două"],
    [40, "m", "patruzeci"],
    [100, "m", "o sută"],
    [101, "m", "o sută unu"],
    [200, "m", "două sute"],
    [345, "m", "trei sute patruzeci și cinci"],
    [1000, "m", "o mie"],
    [1200, "m", "o mie două sute"],
    [2000, "m", "două mii"],
    [2026, "m", "două mii douăzeci și șase"],
    [12000, "m", "douăsprezece mii"],
    [20000, "m", "douăzeci de mii"],
    [21000, "m", "douăzeci și una de mii"],
    [101000, "m", "o sută una mii"],
    [1_000_000, "m", "un milion"],
    [2_500_000, "m", "două milioane cinci sute de mii"],
    [20_000_000, "m", "douăzeci de milioane"],
    [1_000_000_000, "m", "un miliard"],
    [3_000_000_001, "m", "trei miliarde unu"],
  ] as const)("%d (%s) → %s", (n, g, words) => {
    expect(numberWords(n, g)).toBe(words);
  });

  it("puts 'de' after 00 and 20–99", () => {
    expect([0, 1, 19, 20, 21, 100, 101, 119, 120, 1000].map(needsDe)).toEqual([false, false, false, true, true, true, false, false, true, true]);
  });
});

describe("sayRo: counts agree with the noun", () => {
  it.each([
    ["Ai 3 sarcini azi.", "Ai trei sarcini azi."],
    ["2 bucăți", "două bucăți"],
    ["1 bucată", "o bucată"],
    ["21 bucăți", "douăzeci și una de bucăți"],
    ["22 de bucăți", "douăzeci și două de bucăți"],
    ["19 zile", "nouăsprezece zile"],
    ["2 zile", "două zile"],
    ["livrare în 20 zile", "livrare în douăzeci de zile"],
    ["1 an", "un an"],
    ["2 echipamente", "două echipamente"],
    ["12 pompe", "douăsprezece pompe"],
    ["5 buc.", "cinci bucăți"],
    ["1 buc", "o bucată"],
    ["2 × pompă CR 10", "două bucăți de pompă CR zece"],
    ["3 × 4", "trei ori patru"],
  ])("%s → %s", (text, said) => {
    expect(sayRo(text)).toBe(said);
  });
});

describe("sayRo: money", () => {
  it.each([
    ["4.200,50 lei", "patru mii două sute de lei și cincizeci de bani"],
    ["1 leu", "un leu"],
    ["2 lei", "doi lei"],
    ["19 lei", "nouăsprezece lei"],
    ["21 lei", "douăzeci și unu de lei"],
    ["101 lei", "o sută unu lei"],
    ["120 lei", "o sută douăzeci de lei"],
    ["1.200 RON", "o mie două sute de lei"],
    ["0,50 lei", "cincizeci de bani"],
    ["1,5 lei", "un leu și cincizeci de bani"],
    ["1,01 lei", "un leu și un ban"],
    ["Total: 12.400,00 lei.", "Total: douăsprezece mii patru sute de lei."],
    ["1.500.000 lei", "un milion cinci sute de mii de lei"],
    ["€120", "o sută douăzeci de euro"],
    ["120 €", "o sută douăzeci de euro"],
    ["15,99 EUR", "cincisprezece euro și nouăzeci și nouă de cenți"],
    ["$5", "cinci dolari"],
    ["1 USD", "un dolar"],
  ])("%s → %s", (text, said) => {
    expect(sayRo(text)).toBe(said);
  });
});

describe("sayRo: percentages, dates, times", () => {
  it.each([
    ["15%", "cincisprezece la sută"],
    ["reducere 2,5 %", "reducere două virgulă cinci la sută"],
    ["100%", "o sută la sută"],
    ["12.12.2026", "doisprezece decembrie două mii douăzeci și șase"],
    ["12/12/2026", "doisprezece decembrie două mii douăzeci și șase"],
    ["2026-12-01", "întâi decembrie două mii douăzeci și șase"],
    ["5/3/2027", "cinci martie două mii douăzeci și șapte"],
    ["livrare pe 15.01", "livrare pe cincisprezece ianuarie"],
    ["la 10:00", "la ora zece"],
    ["ora 14:30", "ora paisprezece și treizeci"],
    ["orele 9:05", "ora nouă și cinci"],
    ["1:15", "ora unu și cincisprezece"],
    ["2:00", "ora două"],
    ["22:15", "ora douăzeci și două și cincisprezece"],
  ])("%s → %s", (text, said) => {
    expect(sayRo(text)).toBe(said);
  });
});

describe("sayRo: units", () => {
  it.each([
    ["5,5 kW", "cinci virgulă cinci kilowați"],
    ["1 kW", "un kilowatt"],
    ["2 kg", "două kilograme"],
    ["20 m", "douăzeci de metri"],
    ["3 m²", "trei metri pătrați"],
    ["1,5 mm²", "unu virgulă cinci milimetri pătrați"],
    ["50mm", "cincizeci de milimetri"],
    ["6 bar", "șase bari"],
    ["2 h", "două ore"],
    ["20°C", "douăzeci de grade Celsius"],
    ["230 V", "două sute treizeci de volți"],
    ["1 t", "o tonă"],
    ["2,00 kg", "două kilograme"],
  ])("%s → %s", (text, said) => {
    expect(sayRo(text)).toBe(said);
  });
});

describe("sayRo: abbreviations, ids, plain numbers", () => {
  it.each([
    ["Preț fără TVA", "Preț fără te-ve-a"],
    ["nr. 3", "numărul trei"],
    ["Agro Nord SRL", "Agro Nord S-R-L"],
    ["Ferma S.R.L.", "Ferma S-R-L"],
    ["Nordwerk SA", "Nordwerk S-A"],
    ["pompe, ex. Grundfos", "pompe, de exemplu Grundfos"],
    ["pompe, ventilatoare etc.", "pompe, ventilatoare etcetera"],
    ["aprox. 3 zile", "aproximativ trei zile"],
    ["Popescu & Fiii", "Popescu și Fiii"],
    ["preț + TVA", "preț plus te-ve-a"],
    ["tel. 0722 123 456", "telefon zero șapte doi doi unu doi trei patru cinci șase"],
    ["+40 722 123 456", "plus patru zero șapte doi doi unu doi trei patru cinci șase"],
    ["comanda 1234567", "comanda unu doi trei patru cinci șase șapte"],
    ["Pompă CR10, DN50", "Pompă CR10, DN50"],
    ["Pompă CR 10", "Pompă CR zece"],
    ["anul 2026", "anul două mii douăzeci și șase"],
    ["3,5", "trei virgulă cinci"],
    ["3,05", "trei virgulă zero cinci"],
    ["Ai 4200 de lei de încasat", "Ai patru mii două sute de lei de încasat"],
    ["Fără numere aici.", "Fără numere aici."],
  ])("%s → %s", (text, said) => {
    expect(sayRo(text)).toBe(said);
  });

  it("is stable when run twice", () => {
    for (const t of ["4.200,50 lei fără TVA", "2 bucăți, 5 buc. și 3 zile", "12.12.2026 la 10:00", "Agro Nord SRL, nr. 3", "15% din 1.200 RON", "tel. 0722 123 456", "2 × pompă"]) {
      expect(sayRo(sayRo(t))).toBe(sayRo(t));
    }
  });

  it("never throws and keeps empty text empty", () => {
    expect(sayRo("")).toBe("");
    for (const t of ["%%%", "99999999999999 lei", "1.2.3.4", ",,,", "×", "lei", "12:", "0", "00,00 lei", "32.13.2026"]) {
      expect(() => sayRo(t)).not.toThrow();
    }
    expect(sayRo("99999999999999 lei")).not.toMatch(/\d/);
  });
});

describe("chunkForSpeech", () => {
  const words = (pieces: string[]) => pieces.join(" ").replace(/\s[–—-]\s/g, " ").split(/\s+/);

  it("leaves a short sentence alone", () => {
    expect(chunkForSpeech("Ai trei sarcini azi.")).toEqual(["Ai trei sarcini azi."]);
  });

  it("cuts a long sentence at commas, each piece within the limit", () => {
    const s =
      "Am găsit trei furnizori pentru pompele de la Ferma Ionescu, dintre care doi au email pe site, unul e deja în lista ta de furnizori, iar cel mai ieftin cere un termen de livrare de două săptămâni pentru tot echipamentul.";
    const pieces = chunkForSpeech(s, { maxChars: 80 });
    expect(pieces.length).toBeGreaterThan(1);
    for (const p of pieces) expect(p.length).toBeLessThanOrEqual(80);
    expect(pieces[0]!.endsWith(",")).toBe(true);
    expect(words(pieces)).toEqual(s.split(/\s+/));
  });

  it("prefers a comma, then a colon, then a dash, then a space", () => {
    expect(chunkForSpeech("Prima parte e destul de lungă: a doua parte, cu virgulă, continuă", { maxChars: 40 })[0]).toBe("Prima parte e destul de lungă:");
    expect(chunkForSpeech("Prima parte e lungă: a doua, cu virgulă continuă mult", { maxChars: 40 })[0]).toBe("Prima parte e lungă: a doua,");
    expect(chunkForSpeech("Prima parte e destul de lungă – a doua parte continuă aici fără pauze", { maxChars: 40 })[0]).toBe("Prima parte e destul de lungă");
    const spaces = chunkForSpeech("cuvinte fara nicio pauza care tot continua si continua pana departe", { maxChars: 30 });
    for (const p of spaces) expect(p.length).toBeLessThanOrEqual(30);
  });

  it("never splits a Romanian number", () => {
    const s = "Totalul pentru toate pozițiile este 4.200,50 lei fără TVA și transportul se adaugă separat la final";
    const pieces = chunkForSpeech(s, { maxChars: 50 });
    expect(pieces.some((p) => p.includes("4.200,50"))).toBe(true);
  });

  it("hard-cuts a run with no break", () => {
    const pieces = chunkForSpeech("a".repeat(100), { maxChars: 40 });
    expect(pieces.map((p) => p.length)).toEqual([40, 40, 20]);
  });
});

describe("firstClause", () => {
  it("returns the first clause once it's long enough", () => {
    expect(firstClause("Ai trei sarcini azi pentru clientul Ferma Ionescu, dintre care una")).toEqual({
      clause: "Ai trei sarcini azi pentru clientul Ferma Ionescu,",
      rest: "dintre care una",
    });
  });

  it("waits while the clause is short", () => {
    expect(firstClause("Bună, ai trei sarcini")).toBeNull();
    expect(firstClause("Bună, ai trei sarcini", 4)).toEqual({ clause: "Bună,", rest: "ai trei sarcini" });
  });

  it("leaves a finished sentence to splitSentences", () => {
    expect(firstClause("Gata. Ai trei sarcini azi pentru clientul Ferma Ionescu, iar")).toBeNull();
    expect(firstClause("Gata\nAi trei sarcini azi pentru clientul Ferma Ionescu, iar")).toBeNull();
  });

  it("doesn't split numbers or a comma the stream just cut at", () => {
    expect(firstClause("Prețul total pentru pompele de la Hidroinstal e 4.200,50 lei")).toBeNull();
    expect(firstClause("Prețul total pentru pompele de la Hidroinstal e 4.200,")).toBeNull();
  });

  it("splits at a spaced dash", () => {
    expect(firstClause("Ai trei sarcini azi pentru clientul Ferma Ionescu – una restantă")).toEqual({
      clause: "Ai trei sarcini azi pentru clientul Ferma Ionescu",
      rest: "una restantă",
    });
  });
});
