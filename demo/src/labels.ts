import type { Tier } from "@prospect/core/icp_score";
import { ICP_TIER } from "@prospect/core/vocab/lead";
import type { StatusTone } from "@agent-vali/ui";
import type { Bi, Lang } from "./i18n";
import type { ContactSource, EmailStatus, LeadSource } from "./data/mock";
import type { Stage } from "./data/pipeline";

/** Tier labels: Romanian from the exported vocabulary, English alongside. */
const TIER_EN: Record<Tier, string> = { hot: "Hot", warm: "Warm", cold: "Cold", nurture: "Nurture" };
export const tierLabel = (t: Tier, lang: Lang) => (lang === "ro" ? ICP_TIER.label(t) : TIER_EN[t]);
export const tierTone: Record<Tier, StatusTone> = { hot: "ok", warm: "warn", cold: "neutral", nurture: "neutral" };
export const tierColor: Record<Tier, string> = {
  hot: "var(--color-brand-500)",
  warm: "var(--color-brand-300)",
  cold: "var(--color-ink-300)",
  nurture: "var(--color-ink-200)",
};

export const STAGE: Record<Stage, Bi> = {
  rejected: { en: "Rejected", ro: "Respins" },
  discovered: { en: "Discovered", ro: "Descoperit" },
  qualified: { en: "Qualified", ro: "Calificat" },
  contacts_found: { en: "Contacts found", ro: "Contacte găsite" },
};
export const stageTone: Record<Stage, StatusTone> = { rejected: "danger", discovered: "neutral", qualified: "warn", contacts_found: "ok" };

export const SOURCE: Record<LeadSource, Bi> = {
  mfp: { en: "MFP open data", ro: "Date deschise MFP" },
  anaf: { en: "ANAF", ro: "ANAF" },
  listafirme: { en: "Company registry", ro: "listafirme" },
};

export const CONTACT_SOURCE: Record<ContactSource, Bi> = {
  company_site: { en: "Company website", ro: "Site-ul firmei" },
  registry_admin: { en: "Registry (administrator)", ro: "listafirme (administrator)" },
  job_ad: { en: "Job ad", ro: "Anunț de angajare" },
  email_pattern: { en: "Email pattern", ro: "Tipar de email" },
  procurement: { en: "Public procurement", ro: "Achiziții publice" },
};

export const EMAIL_STATUS: Record<EmailStatus, { label: Bi; tone: StatusTone }> = {
  verified: { label: { en: "Verified", ro: "Verificat" }, tone: "ok" },
  catch_all: { label: { en: "Catch-all", ro: "Acceptă orice" }, tone: "warn" },
  unverified: { label: { en: "Unverified", ro: "Neverificat" }, tone: "neutral" },
};

/** Score reasons, both languages. Keys are the ones icp_score.ts returns. */
export const REASON: Record<string, Bi> = {
  industry_match: { en: "Manufacturing CAEN code", ro: "Cod CAEN de producție" },
  size_in_range: { en: "Headcount in range", ro: "Număr de angajați potrivit" },
  location_match: { en: "Located in Romania", ro: "Sediu în România" },
  keyword_match: { en: "Industry keyword", ro: "Cuvânt cheie din industrie" },
  title_match: { en: "Contact in a target role", ro: "Contact în rolul căutat" },
  seniority_match: { en: "Contact can decide", ro: "Contactul poate decide" },
  department_match: { en: "Relevant department reachable", ro: "Departament relevant găsit" },
  hiring_signal: { en: "Hiring maintenance or production staff", ro: "Angajează la mentenanță sau producție" },
  verified_role_inbox: { en: "Verified department inbox", ro: "Adresă de departament verificată" },
  revenue_growth: { en: "Turnover growing", ro: "Cifra de afaceri crește" },
  profitable: { en: "Closed the last year in profit", ro: "Ultimul an încheiat cu profit" },
  investing: { en: "Fixed assets growing (investing)", ro: "Activele fixe cresc (investește)" },
  "reject:anaf_inactive": { en: "Inactive at ANAF", ro: "Inactivă la ANAF" },
  "reject:vat_cancelled": { en: "VAT registration cancelled", ro: "Cod TVA anulat" },
  "reject:employees_below": { en: "Fewer than 10 employees", ro: "Sub 10 angajați" },
  "reject:revenue_below": { en: "Turnover under RON 1M", ro: "Cifra de afaceri sub 1M RON" },
  "reject:legal_form": { en: "Legal form never a client", ro: "Formă juridică exclusă" },
};

export const ROLE: Record<string, Bi> = {
  ownership_decision_makers: { en: "Owner / GM", ro: "Proprietar / DG" },
  plant_leadership: { en: "Plant leadership", ro: "Conducere fabrică" },
  operations: { en: "Operations", ro: "Operațiuni" },
  production: { en: "Production", ro: "Producție" },
  maintenance: { en: "Maintenance", ro: "Mentenanță" },
  maintenance_technician: { en: "Maintenance tech", ro: "Tehnician mentenanță" },
  quality: { en: "Quality", ro: "Calitate" },
  procurement: { en: "Procurement", ro: "Achiziții" },
  engineering: { en: "Engineering", ro: "Inginerie" },
  supply_chain: { en: "Supply chain", ro: "Logistică" },
  general: { en: "Front office", ro: "Secretariat" },
};
