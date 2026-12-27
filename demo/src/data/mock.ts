/**
 * Made-up data for the demo. Every company, tax ID, person, address and figure
 * is invented and generated from a fixed seed, so the demo looks the same on
 * every load. Tax IDs (CUI) are 9 digits starting with 9: they pass the
 * Romanian check digit but sit far above any number ANAF has issued, so they
 * can't belong to a real company. Websites and emails use example.com.
 */
import caenJson from "@config/caen_factory_codes.json";
import judeteJson from "@config/judete.json";
import titlesJson from "@config/factory_titles.json";
import { emailCandidates } from "@prospect/core/cs_names";

// --- seeded random --------------------------------------------------------------

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261227);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
const int = (lo: number, hi: number) => Math.floor(between(lo, hi + 1));
const chance = (p: number) => rand() < p;

// --- config ---------------------------------------------------------------------

export type CaenGroup = { key: string; prefixes: string[]; name_en: string; name_ro: string };
export const CAEN_GROUPS: CaenGroup[] = Object.entries(caenJson as Record<string, unknown>)
  .filter(([k, v]) => !k.startsWith("_") && typeof v === "object")
  .map(([key, v]) => ({ key, ...(v as Omit<CaenGroup, "key">) }));

export const COUNTIES: Record<string, string> = Object.fromEntries(
  Object.entries(judeteJson as Record<string, string>).filter(([k]) => !k.startsWith("_")),
);

type TitleSet = { en?: string[]; ro?: string[] };
export const TITLES = Object.fromEntries(
  Object.entries(titlesJson as Record<string, unknown>).filter(([k, v]) => !k.startsWith("_") && typeof v === "object"),
) as Record<string, TitleSet>;

// --- types ----------------------------------------------------------------------

export interface FinancialYear {
  year: number;
  turnover: number;
  profit: number;
  fixedAssets: number;
  employees: number;
}

export type ContactSource = "company_site" | "registry_admin" | "job_ad" | "email_pattern" | "procurement";
export type EmailStatus = "verified" | "catch_all" | "unverified";

export interface Contact {
  id: string;
  kind: "person" | "role_inbox";
  name: string;
  title: string;
  roleGroup: string;
  seniority: "owner" | "director" | "manager" | null;
  email: string;
  emailStatus: EmailStatus;
  confidence: number;
  source: ContactSource;
}

export interface JobAd {
  id: string;
  title: string;
  group: string;
  employer: string;
  city: string;
  source: "board" | "ats" | "registry";
  daysAgo: number;
}

export interface ProcurementContract {
  id: string;
  authority: string;
  object: Bilingual;
  valueRon: number;
  year: number;
  procedure: "direct" | "open" | "simplified";
}

export type Bilingual = { en: string; ro: string };
export type LeadSource = "mfp" | "anaf" | "listafirme";

export interface Company {
  id: string;
  cui: string;
  name: string;
  legalForm: "SRL" | "SA";
  caen: string;
  caenGroup: string;
  county: string;
  city: string;
  employees: number;
  domain: string;
  years: FinancialYear[];
  inactive: boolean;
  vatCancelled: boolean;
  source: LeadSource;
  /** A paid registry lookup was used for this company (administrators + website). */
  paidLookup: boolean;
  contacts: Contact[];
  jobs: JobAd[];
  procurement: ProcurementContract[];
  discoveredDaysAgo: number;
}

// --- generators -----------------------------------------------------------------

/** Romanian CUI check digit, key 753217532. */
export function cuiCheckDigit(body: string): number {
  const key = "753217532";
  const padded = body.padStart(9, "0");
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(padded[i]) * Number(key[i]);
  return ((sum * 10) % 11) % 10;
}
export const cuiValid = (cui: string) => /^\d{2,10}$/.test(cui) && cuiCheckDigit(cui.slice(0, -1)) === Number(cui.at(-1));

const usedCui = new Set<string>();
function makeCui(): string {
  for (;;) {
    const body = `9${String(int(0, 99_999_999)).padStart(8, "0")}`;
    const cui = `${body}${cuiCheckDigit(body)}`;
    if (!usedCui.has(cui)) {
      usedCui.add(cui);
      return cui;
    }
  }
}

const ROOTS: Record<string, string[]> = {
  food_production: ["Panivest", "Lactafel", "Agrovira", "Morarita"],
  beverages: ["Izvoralia", "Vinarel"],
  textiles: ["Textoria", "Firalux"],
  apparel: ["Croialex", "Confectis"],
  leather: ["Pielarco"],
  wood: ["Lemnaris", "Brădetic"],
  paper: ["Cartonal", "Hârtilex"],
  printing: ["Tipograf Nova"],
  chemicals: ["Chimorex", "Reactivia"],
  pharmaceuticals: ["Farmavio"],
  plastics_rubber: ["Polimerix", "Plastoria"],
  non_metallic_minerals: ["Ceramiva", "Betonel"],
  basic_metals: ["Oțelaris", "Fontalex"],
  metal_fabrication: ["Metalforja", "Ferotek", "Sudoria"],
  electronics: ["Electronis"],
  electrical_equipment: ["Voltaria", "Cablonex"],
  machinery: ["Mecanorix", "Utilajex"],
  automotive: ["Autocompa", "Motorell"],
  other_transport: ["Vagonis"],
  furniture: ["Mobilaris", "Casamobi"],
  other_manufacturing: ["Fabrilux"],
  repair: ["Reparatek"],
};
const PLACES = ["Nord", "Vest", "Est", "Sud", "Carpatic", "Câmpia", "Colina", "Podiș", "Delta", "Valea Verde"];
const WEIGHTED_GROUPS = [
  "food_production", "food_production", "metal_fabrication", "metal_fabrication", "metal_fabrication", "machinery", "machinery",
  "plastics_rubber", "plastics_rubber", "furniture", "furniture", "wood", "automotive", "automotive", "electrical_equipment",
  "beverages", "textiles", "apparel", "chemicals", "paper", "non_metallic_minerals", "basic_metals", "printing", "repair",
];
const COUNTY_POOL = ["CJ", "TM", "BV", "AR", "BH", "SB", "MS", "IS", "B", "IF", "PH", "AG", "DJ", "CT", "BC", "SV", "AB", "HD", "BN", "GL", "OT", "VL"];
const FIRST = ["Andrei", "Mihai", "Elena", "Ioana", "Radu", "Cristina", "Bogdan", "Alina", "Sorin", "Daniela", "Vlad", "Irina", "Dan", "Monica", "Lucian", "Raluca", "Cătălin", "Simona"];
const LAST = ["Popa", "Stan", "Dobre", "Marin", "Lungu", "Barbu", "Toma", "Ene", "Nistor", "Oprea", "Matei", "Neagu", "Rusu", "Moldovan", "Ciobanu", "Sava"];
const AUTHORITIES = [
  "Agenția Regională Delta Nord", "Uzina de Apă Colina Verde", "Regia de Transport Stejarul", "Spitalul Orășenesc Valea Lungă Nouă",
  "Compania de Utilități Vest-Câmpia", "Administrația Parcului Industrial Podiș", "Centrul Logistic Regional Carpatic",
];
const OBJECTS: Bilingual[] = [
  { en: "Spare parts for pumping stations", ro: "Piese de schimb pentru stații de pompare" },
  { en: "Steel structures for a storage hall", ro: "Structuri metalice pentru hală de depozitare" },
  { en: "Annual maintenance of production lines", ro: "Mentenanță anuală linii de producție" },
  { en: "Industrial furniture and workbenches", ro: "Mobilier industrial și bancuri de lucru" },
  { en: "Plastic containers and pallets", ro: "Recipiente și paleți din plastic" },
  { en: "Electrical cabinets and wiring", ro: "Tablouri electrice și cablaje" },
];
const SIGNAL_JOBS: { group: string; en: string; ro: string }[] = [
  { group: "maintenance", en: "Maintenance manager", ro: "Șef mentenanță" },
  { group: "maintenance_technician", en: "Maintenance electrician", ro: "Electrician întreținere" },
  { group: "production", en: "Production shift lead", ro: "Șef de tură producție" },
  { group: "quality", en: "Quality inspector", ro: "Inspector calitate" },
  { group: "engineering", en: "Process engineer", ro: "Inginer de proces" },
];

const slug = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function makeYears(employees: number, group: string): FinancialYear[] {
  const count = int(3, 8);
  const last = 2025;
  const perHead = group === "food_production" || group === "basic_metals" ? between(260_000, 650_000) : between(110_000, 480_000);
  const trend = between(-0.1, 0.16);
  let turnover = employees * perHead * between(0.7, 0.85);
  let fixed = turnover * between(0.25, 0.6);
  let staff = Math.max(8, Math.round(employees * between(0.75, 0.95)));
  const out: FinancialYear[] = [];
  for (let y = last - count + 1; y <= last; y++) {
    turnover *= 1 + trend + between(-0.07, 0.07);
    fixed *= 1 + trend * between(0.4, 1.6) + between(-0.05, 0.08);
    staff = Math.max(8, Math.round(staff * (1 + trend * 0.4 + between(-0.04, 0.05))));
    const margin = between(-0.04, 0.11);
    out.push({ year: y, turnover: Math.round(turnover), profit: Math.round(turnover * margin), fixedAssets: Math.round(fixed), employees: staff });
  }
  out[out.length - 1]!.employees = employees;
  return out;
}

const SENIORITY: Record<string, Contact["seniority"]> = {
  ownership_decision_makers: "owner",
  plant_leadership: "director",
  operations: "director",
  production: "manager",
  maintenance: "manager",
  quality: "manager",
  procurement: "manager",
  supply_chain: "manager",
};

function makeContacts(domain: string, paid: boolean): Contact[] {
  const out: Contact[] = [];
  const n = paid ? (chance(0.8) ? int(1, 3) : 0) : 0;
  const groups = ["ownership_decision_makers", "maintenance", "production", "plant_leadership", "procurement", "quality", "operations"];
  for (let i = 0; i < n; i++) {
    const group = i === 0 ? (chance(0.55) ? "ownership_decision_makers" : pick(["general", "procurement", "quality"])) : pick(groups);
    const roTitles = TITLES[group]?.ro ?? ["manager"];
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const source: ContactSource = i === 0 && group === "ownership_decision_makers" ? "registry_admin" : pick(["company_site", "job_ad", "email_pattern", "procurement"] as const);
    // The real pattern list from the exported code: most common Romanian SME address first.
    const candidates = emailCandidates(name, domain, 3);
    const email = candidates[source === "email_pattern" ? int(0, candidates.length - 1) : 0] ?? `office@${domain}`;
    const emailStatus: EmailStatus = source === "email_pattern" ? pick(["catch_all", "unverified"] as const) : pick(["verified", "verified", "catch_all"] as const);
    out.push({
      id: `${domain}-${i}`,
      kind: "person",
      name,
      title: pick(roTitles),
      roleGroup: group,
      seniority: SENIORITY[group] ?? null,
      email,
      emailStatus,
      confidence: Number((source === "registry_admin" ? between(0.88, 0.98) : source === "email_pattern" ? between(0.45, 0.7) : between(0.7, 0.93)).toFixed(2)),
      source,
    });
  }
  if (paid && chance(0.3)) {
    const box = pick([["intretinere", "maintenance"], ["productie", "production"], ["achizitii", "procurement"]] as const);
    out.push({
      id: `${domain}-inbox`,
      kind: "role_inbox",
      name: box[0],
      title: box[1],
      roleGroup: box[1],
      seniority: null,
      email: `${box[0]}@${domain}`,
      emailStatus: "verified",
      confidence: 0.9,
      source: "company_site",
    });
  }
  return out;
}

function makeJobs(name: string, legalForm: string, city: string): JobAd[] {
  if (!chance(0.45)) return [];
  const n = int(1, 3);
  const core = name.replace(/ (SRL|SA)$/, "");
  return Array.from({ length: n }, (_, i) => {
    const job = pick(SIGNAL_JOBS);
    // Employer as the ad writes it: exact legal name, without the legal form, or a shortened name.
    const employer = pick([`${core} ${legalForm}`, core, `${core.split(" ")[0]} Group`]);
    return {
      id: `${slug(name)}-job-${i}`,
      title: chance(0.5) ? job.ro : job.en,
      group: job.group,
      employer,
      city,
      source: pick(["board", "ats", "registry"] as const),
      daysAgo: int(1, 40),
    };
  });
}

function makeProcurement(name: string): ProcurementContract[] {
  if (!chance(0.25)) return [];
  return Array.from({ length: int(1, 3) }, (_, i) => ({
    id: `${slug(name)}-pc-${i}`,
    authority: pick(AUTHORITIES),
    object: pick(OBJECTS),
    valueRon: Math.round(between(40_000, 2_400_000) / 1000) * 1000,
    year: int(2022, 2025),
    procedure: pick(["direct", "open", "simplified"] as const),
  }));
}

function makeCompanies(count: number): Company[] {
  const names = new Set<string>();
  const out: Company[] = [];
  while (out.length < count) {
    const group = pick(WEIGHTED_GROUPS);
    const legalForm: Company["legalForm"] = chance(0.82) ? "SRL" : "SA";
    const name = `${pick(ROOTS[group] ?? ["Fabrilux"])} ${pick(PLACES)} ${legalForm}`;
    if (names.has(name)) continue;
    names.add(name);
    const prefix = CAEN_GROUPS.find((g) => g.key === group)?.prefixes[0] ?? "25";
    const county = pick(COUNTY_POOL);
    const employees = Math.round(Math.exp(between(Math.log(6), Math.log(950))));
    const source: LeadSource = chance(0.7) ? "mfp" : chance(0.6) ? "anaf" : "listafirme";
    const domain = `${slug(name.replace(/ (SRL|SA)$/, ""))}.example.com`;
    const years = makeYears(employees, group);
    const inactive = chance(0.04);
    // Free first, pay last: only companies that passed the free filters get a paid lookup.
    const passesFree = employees >= 20 && years.at(-1)!.turnover >= 2_500_000 && !inactive;
    const paidLookup = passesFree && chance(0.55);
    out.push({
      id: slug(name),
      cui: makeCui(),
      name,
      legalForm,
      caen: `${prefix}${String(int(1, 99)).padStart(2, "0")}`,
      caenGroup: group,
      county,
      city: COUNTIES[county] ?? county,
      employees,
      domain,
      years,
      inactive,
      vatCancelled: chance(0.03),
      source,
      paidLookup,
      contacts: makeContacts(domain, paidLookup),
      jobs: makeJobs(name, legalForm, COUNTIES[county] ?? county),
      procurement: makeProcurement(name),
      discoveredDaysAgo: int(0, 60),
    });
  }
  return out;
}

export const COMPANIES: Company[] = makeCompanies(62);

// --- discovery runs and spend -----------------------------------------------------

export interface DiscoveryRun {
  id: string;
  preset: string;
  daysAgo: number;
  hour: number;
  scanned: number;
  matched: number;
  anafCalls: number;
  paidCredits: number;
  contacts: number;
  durationS: number;
  status: "done" | "partial";
}

export const RUNS: DiscoveryRun[] = [
  { id: "r6", preset: "all_factories", daysAgo: 0, hour: 9, scanned: 48_210, matched: 41, anafCalls: 41, paidCredits: 9, contacts: 17, durationS: 212, status: "done" },
  { id: "r5", preset: "food_production_only", daysAgo: 1, hour: 14, scanned: 48_210, matched: 12, anafCalls: 12, paidCredits: 4, contacts: 6, durationS: 96, status: "done" },
  { id: "r4", preset: "all_factories", daysAgo: 3, hour: 10, scanned: 48_210, matched: 38, anafCalls: 38, paidCredits: 20, contacts: 22, durationS: 301, status: "partial" },
  { id: "r3", preset: "anaf_direct", daysAgo: 6, hour: 8, scanned: 1_260, matched: 25, anafCalls: 25, paidCredits: 0, contacts: 3, durationS: 74, status: "done" },
  { id: "r2", preset: "listafirme_default", daysAgo: 9, hour: 16, scanned: 48_210, matched: 30, anafCalls: 30, paidCredits: 14, contacts: 19, durationS: 188, status: "done" },
];

/** Spent today, in the shape the exported budget code takes. */
export const SPENT_TODAY = { claude: 2.18, serper: 0.71, listafirme: 9 };
/** Free search quota used this month (Serper's free tier and Brave's monthly allowance). */
export const SEARCH_QUOTA = [
  { engine: "Serper", used: 1_642, cap: 2_500 },
  { engine: "Brave", used: 512, cap: 950 },
];

// --- registry record, sends (lead page and Rulări) ---------------------------------

/** A stable number from a string, so derived details don't move the shared random sequence. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const STREETS = ["Str. Fabricii", "Str. Industriilor", "Calea Uzinei", "Str. Meșteșugarilor", "Bd. Muncii", "Str. Atelierelor", "Str. Morii"];

export interface RegistryRecord {
  /** Trade register number, "J12/1234/2011". */
  regCom: string;
  /** Registration date, ISO day. */
  registeredOn: string;
  address: string;
  /** A made-up landline in a range no one uses. */
  phone: string;
  vatPayer: boolean;
  eInvoice: boolean;
}

/** What the free ANAF lookup returns for a company, invented from its id. */
export function registryRecord(c: Company): RegistryRecord {
  const r = mulberry32(hash(c.id));
  const year = 1993 + Math.floor(r() * 28);
  const month = 1 + Math.floor(r() * 12);
  const day = 1 + Math.floor(r() * 28);
  const countyNo = String(1 + Math.floor(r() * 40)).padStart(2, "0");
  return {
    regCom: `J${countyNo}/${100 + Math.floor(r() * 4800)}/${year}`,
    registeredOn: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    address: `${STREETS[Math.floor(r() * STREETS.length)]} nr. ${1 + Math.floor(r() * 120)}, ${c.city}`,
    phone: `+40 300 000 ${String(100 + Math.floor(r() * 900))}`,
    vatPayer: !c.vatCancelled && r() > 0.08,
    eInvoice: r() > 0.2,
  };
}

/** One confirmed live send, as the send audit records it. */
export interface SendRow {
  id: string;
  kind: "sent" | "scheduled";
  mode: "test" | "prod";
  what: "outreach" | "offer" | "reply" | "meeting_invite";
  companyId: string;
  to: string;
  /** Set when a test send was rerouted to the team inbox. */
  routedTo: string | null;
  subject: Bilingual;
  actor: string;
  confirmText: string | null;
  daysAgo: number;
  hour: number;
  runId: string;
}

const people = COMPANIES.filter((c) => c.contacts.some((x) => x.kind === "person"));
const personOf = (i: number) => {
  const c = people[i % Math.max(1, people.length)]!;
  return { c, email: c.contacts.find((x) => x.kind === "person")!.email };
};

export const SENDS: SendRow[] = [
  { what: "outreach", mode: "prod", subject: { en: "Maintenance of the production lines", ro: "Mentenanța liniilor de producție" }, confirmText: "TRIMITE", daysAgo: 0, hour: 9 },
  { what: "outreach", mode: "test", subject: { en: "A question about your packing line", ro: "O întrebare despre linia de ambalare" }, confirmText: null, daysAgo: 0, hour: 8 },
  { what: "meeting_invite", mode: "prod", subject: { en: "Site audit, Thursday 10:00", ro: "Audit la fața locului, joi 10:00" }, confirmText: "TRIMITE", daysAgo: 1, hour: 15 },
  { what: "offer", mode: "prod", subject: { en: "Offer: spare parts kit and service plan", ro: "Ofertă: kit de piese și plan de service" }, confirmText: "TRIMITE", daysAgo: 2, hour: 11 },
  { what: "reply", mode: "prod", subject: { en: "Re: Maintenance of the production lines", ro: "Re: Mentenanța liniilor de producție" }, confirmText: null, daysAgo: 3, hour: 16 },
  { what: "outreach", mode: "test", subject: { en: "Cutting downtime on the compressors", ro: "Mai puține opriri la compresoare" }, confirmText: null, daysAgo: 4, hour: 10 },
].map((s, i) => {
  const p = personOf(i * 3 + 1);
  return {
    ...s,
    what: s.what as SendRow["what"],
    mode: s.mode as SendRow["mode"],
    id: `send-${i}`,
    kind: "sent" as const,
    companyId: p.c.id,
    to: p.email,
    routedTo: s.mode === "test" ? "echipa@agent-vali.example.com" : null,
    actor: ["user_demo_a1b2c3", "user_demo_f4e5d6"][i % 2]!,
    runId: `send-outreach-${String(i + 1).padStart(3, "0")}`,
  };
});

/** Sends held until the sending window opens (weekdays, office hours). */
export const SCHEDULED_SENDS: Array<{ id: string; what: "outreach" | "offer"; companyId: string | null; inHours: number; actor: string }> = [
  { id: "sch-1", what: "outreach", companyId: personOf(7).c.id, inHours: 14, actor: "user_demo_a1b2c3" },
  { id: "sch-2", what: "offer", companyId: personOf(11).c.id, inHours: 38, actor: "user_demo_f4e5d6" },
  { id: "sch-3", what: "outreach", companyId: null, inHours: 14, actor: "user_demo_a1b2c3" },
];
