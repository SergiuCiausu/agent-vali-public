/**
 * Romanian county (județ) helpers shared by Convex functions and the CLI.
 * Pure TS — no Node or Convex APIs — so both bundles can import it.
 *
 * ANAF's v9 response carries the ISO code directly in
 * `adresa_sediu_social.scod_JudetAuto` (e.g. "AB", "CT", "B"); prefer that and
 * fall back to parsing the free-text address only when it's missing.
 */

export const COUNTY_NAMES: Record<string, string> = {
  AB: "Alba", AG: "Argeș", AR: "Arad", B: "București", BC: "Bacău", BH: "Bihor",
  BN: "Bistrița-Năsăud", BR: "Brăila", BT: "Botoșani", BV: "Brașov", BZ: "Buzău",
  CJ: "Cluj", CL: "Călărași", CS: "Caraș-Severin", CT: "Constanța", CV: "Covasna",
  DB: "Dâmbovița", DJ: "Dolj", GJ: "Gorj", GL: "Galați", GR: "Giurgiu",
  HD: "Hunedoara", HR: "Harghita", IF: "Ilfov", IL: "Ialomița", IS: "Iași",
  MH: "Mehedinți", MM: "Maramureș", MS: "Mureș", NT: "Neamț", OT: "Olt",
  PH: "Prahova", SB: "Sibiu", SJ: "Sălaj", SM: "Satu Mare", SV: "Suceava",
  TL: "Tulcea", TM: "Timiș", TR: "Teleorman", VL: "Vâlcea", VN: "Vrancea", VS: "Vaslui",
};

/** "Bistrița-Năsăud" → "BISTRITANASAUD" (diacritics, spaces, dashes removed). */
function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[şș]/gi, "s")
    .replace(/[ţț]/gi, "t")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

const CODE_BY_NORMALIZED_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(COUNTY_NAMES).map(([code, name]) => [norm(name), code]),
);
CODE_BY_NORMALIZED_NAME["MUNICIPIULBUCURESTI"] = "B";

/** ISO code from a county name in any spelling ("CONSTANTA", "Constanța") or an ISO code itself. */
export function countyCodeFromName(name: string | null | undefined): string {
  if (!name) return "";
  const trimmed = name.trim().toUpperCase();
  if (COUNTY_NAMES[trimmed]) return trimmed;
  return CODE_BY_NORMALIZED_NAME[norm(name)] ?? "";
}

/** Fallback: "JUD. ALBA, MUN. ALBA IULIA, …" → "AB". Bucharest addresses use "MUNICIPIUL BUCUREȘTI". */
export function countyCodeFromAddress(adresa: string | null | undefined): string {
  if (!adresa) return "";
  const m = adresa.match(/(?:JUD|JUDET|JUDEȚ|JUDEŢ)[.:\s]+([^,]+?)(?:,|$)/i);
  if (m) {
    const code = countyCodeFromName(m[1]);
    if (code) return code;
  }
  if (/BUCURE[SȘŞ]TI/i.test(adresa)) return "B";
  return "";
}

/** Minimal shape of the ANAF v9 address blocks we read. */
export interface AnafAddressBlocks {
  date_generale?: { adresa?: string };
  adresa_sediu_social?: { scod_JudetAuto?: string; sdenumire_Judet?: string; sdenumire_Localitate?: string };
  adresa_domiciliu_fiscal?: { dcod_JudetAuto?: string; ddenumire_Judet?: string; ddenumire_Localitate?: string };
}

/** Best-effort county code for one ANAF `found[]` entry. "" when unknown. */
export function countyFromAnaf(entry: AnafAddressBlocks): string {
  const s = entry.adresa_sediu_social;
  const d = entry.adresa_domiciliu_fiscal;
  return (
    countyCodeFromName(s?.scod_JudetAuto) ||
    countyCodeFromName(s?.sdenumire_Judet) ||
    countyCodeFromName(d?.dcod_JudetAuto) ||
    countyCodeFromName(d?.ddenumire_Judet) ||
    countyCodeFromAddress(entry.date_generale?.adresa)
  );
}

/** City/locality from ANAF ("Mun. Alba Iulia" → "Alba Iulia"). */
export function cityFromAnaf(entry: AnafAddressBlocks): string | null {
  const raw = entry.adresa_sediu_social?.sdenumire_Localitate ?? entry.adresa_domiciliu_fiscal?.ddenumire_Localitate;
  if (raw) return raw.replace(/^(Mun\.|Municipiul|Oraș|Oras|Ors\.|Com\.|Comuna|Sat)\s*/i, "").trim() || null;
  const m = entry.date_generale?.adresa?.match(/(?:MUN|ORS|ORAȘ|COM)[.:\s]+([A-ZĂÂÎȘȚ0-9\s-]+?)(?:,|$|\s{2,})/i);
  return m ? m[1]!.trim().replace(/\s+/g, " ") : null;
}
