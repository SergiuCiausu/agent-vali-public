/**
 * ANAF webservice client as a Convex internal action. HTTP-only, no fs.
 */
import { anafPhone } from "../../packages/prospect/core/company_line";
import { legalFormFrom, vatFlags } from "../../packages/prospect/core/icp_score";
import { internalAction } from "../_readOnly";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import { cityFromAnaf, countyFromAnaf, type AnafAddressBlocks } from "./_ro_counties";

const ANAF_URL = "https://webservicesp.anaf.ro/api/PlatitorTvaRest/v9/tva";

interface AnafFoundEntry extends AnafAddressBlocks {
  date_generale?: {
    cui?: number;
    denumire?: string;
    adresa?: string;
    telefon?: string;
    cod_CAEN?: string;
    forma_juridica?: string;
  };
  inregistrare_scop_Tva?: { scpTVA?: boolean; perioade_TVA?: Array<{ data_sfarsit_ScpTVA?: string | null; data_anul_imp_ScpTVA?: string | null }> };
  stare_inactiv?: { statusInactivi?: boolean };
}

interface AnafResponse {
  cod?: number;
  message?: string;
  notFound?: Array<unknown>;
  found: AnafFoundEntry[];
}

export interface SeededCompany {
  cui: string;
  name: string;
  /** Null when neither ANAF's forma_juridica nor the name says (pipeline-50-plan.md, #6). */
  legal_form: string | null;
  caen_primary: string;
  caen_description: string | null;
  county: string;
  city: string | null;
  address: string | null;
  company_phone: string | null;
  domain: string | null;
  employees: number | null;
  revenue_ron: number | null;
  revenue_eur: number | null;
  profit_ron: number | null;
  year_founded: number | null;
  /** "active" (VAT-registered), "cancelled" (was registered, isn't now), "not_registered". Older rows: "suspended" = not registered. */
  vat_status: string;
  dissolved: boolean;
  administrators: Array<{ full_name: string; role: string }>;
}

/** ANAF documents max 100 CUIs per request and ~1 request/second. */
export const ANAF_MAX_BATCH = 100;
const ANAF_MIN_INTERVAL_MS = 1100;
let lastAnafCallAt = 0;

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/**
 * Plain helper (not a Convex function) so actions can call it directly without
 * an extra runAction hop. Paces calls to ≥1.1s apart within one action run and
 * retries 429/5xx with backoff.
 */
export interface AnafLookupResult {
  found: SeededCompany[];
  notFound: string[];
  /** Untouched ANAF entry per found CUI (key = CUI as returned by ANAF). */
  raw: Record<string, unknown>;
}

export async function anafLookup(cuis: string[]): Promise<AnafLookupResult> {
  if (cuis.length === 0) return { found: [], notFound: [], raw: {} };
  if (cuis.length > ANAF_MAX_BATCH) throw new Error(`anafLookup: maximum ${ANAF_MAX_BATCH} CUI-uri per apel, primite ${cuis.length}`);
  const today = new Date().toISOString().slice(0, 10);
  const body = JSON.stringify(cuis.map(cui => ({ cui: Number(cui), data: today })));

  let json: AnafResponse | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = lastAnafCallAt + ANAF_MIN_INTERVAL_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastAnafCallAt = Date.now();
    const resp = await fetch(ANAF_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    if (resp.status === 429 || resp.status >= 500) {
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (!resp.ok) throw new Error(`ANAF HTTP ${resp.status}`);
    json = (await resp.json()) as AnafResponse;
    break;
  }
  if (!json) throw new Error("ANAF indisponibil după 4 încercări");
  if (!Array.isArray(json.found)) {
    throw new Error(`ANAF a returnat o eroare: ${json.message ?? json.cod ?? "lipsește lista „found”"}`);
  }

  const found: SeededCompany[] = [];
  const raw: Record<string, unknown> = {};
  for (const entry of json.found) {
    const g = entry.date_generale ?? {};
    const cuiStr = String(g.cui ?? "");
    if (!cuiStr) continue;
    raw[cuiStr] = entry;
    const vat = vatFlags(entry);
    const dissolved = entry.stare_inactiv?.statusInactivi === true;
    found.push({
      cui: cuiStr,
      name: g.denumire ?? "(unknown)",
      legal_form: legalFormFrom(g.forma_juridica, g.denumire),
      caen_primary: normalizeCaen(g.cod_CAEN),
      caen_description: null,
      county: countyFromAnaf(entry),
      city: cityFromAnaf(entry),
      address: g.adresa ?? null,
      company_phone: anafPhone(g.telefon),
      domain: null,
      employees: null,
      revenue_ron: null,
      revenue_eur: null,
      profit_ron: null,
      year_founded: null,
      // #5: never-registered isn't "cancelled", and the inactive flag lives in `dissolved`.
      vat_status: vat.vat_registered ? "active" : vat.vat_cancelled ? "cancelled" : "not_registered",
      dissolved,
      administrators: [{ full_name: "(fill from listafirme.ro)", role: "Administrator" }],
    });
  }
  const foundSet = new Set(found.map(c => String(Number(c.cui))));
  const notFound = cuis.filter(c => !foundSet.has(String(Number(c))));
  return { found, notFound, raw };
}

/** companiesSeed.upsertMany rows, carrying the raw ANAF entry alongside. */
export function seedRows(found: SeededCompany[], raw: Record<string, unknown>) {
  return found.map(c => ({ cui: c.cui, data: c, anafRaw: raw[c.cui] ?? raw[String(Number(c.cui))] }));
}

/**
 * CAEN Rev.2 codes are always 4 digits. ANAF (and the MFP dataset) send them as
 * numbers, dropping the leading zero: 0111 → "111", which would then be read as
 * division 11 (beverages) instead of 01 (agriculture).
 */
export function normalizeCaen(raw: string | number | null | undefined): string {
  const s = String(raw ?? "").trim();
  return /^\d{3}$/.test(s) ? s.padStart(4, "0") : s;
}


/** Fetch a batch of CUIs from ANAF and persist to companiesSeed. Returns found + notFound. */
export const fetchAndSeedBatch = internalAction({
  args: { cuis: v.array(v.string()) },
  handler: async (ctx, { cuis }): Promise<{ found: SeededCompany[]; notFound: string[] }> => {
    const found: SeededCompany[] = [];
    const notFound: string[] = [];
    const raw: Record<string, unknown> = {};
    for (let i = 0; i < cuis.length; i += ANAF_MAX_BATCH) {
      const res = await anafLookup(cuis.slice(i, i + ANAF_MAX_BATCH));
      found.push(...res.found);
      notFound.push(...res.notFound);
      Object.assign(raw, res.raw);
    }
    if (found.length > 0) {
      await ctx.runMutation(internal.prospect.companiesSeed.upsertManyInternal, { companies: seedRows(found, raw) });
    }
    return { found, notFound };
  },
});
