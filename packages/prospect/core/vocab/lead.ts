import type { LeadStage } from "../schemas";
import type { LeadSource } from "../lead_source";
import type { Tier } from "../icp_score";
import { defineVocab } from "./define";

/** Pipeline order. */
export const LEAD_STAGE = defineVocab<LeadStage>({
  discovered: { label: "Descoperit", tone: "neutral" },
  qualified: { label: "Calificat", tone: "info" },
  rejected: { label: "Respins", tone: "danger" },
  contacts_found: { label: "Contacte găsite", tone: "info" },
  outreach_started: { label: "Prospectare începută", tone: "info" },
  audit_accepted: { label: "Audit acceptat", tone: "brand" },
  audit_declined: { label: "Audit refuzat", tone: "danger" },
  lost: { label: "Pierdut", tone: "danger" },
  audit_completed: { label: "Audit finalizat", tone: "info" },
  profile_complete: { label: "Profil complet", tone: "info" },
  solutions_drafted: { label: "Soluții redactate", tone: "info" },
  offers_ready: { label: "Oferte pregătite", tone: "brand" },
  offers_sent: { label: "Oferte trimise", tone: "ok" },
});

export const LEAD_SOURCE = defineVocab<LeadSource>({
  mfp: { label: "Descoperire MFP", tone: "neutral" },
  anaf_direct: { label: "Listă de CUI-uri", tone: "neutral" },
  listafirme: { label: "listafirme", tone: "neutral" },
  csv: { label: "Import fișier (CSV/Excel)", tone: "neutral" },
  manual: { label: "Adăugat manual", tone: "neutral" },
  referral: { label: "Recomandare", tone: "neutral" },
});

export const ICP_TIER = defineVocab<Tier>({
  hot: { label: "Fierbinte", tone: "brand" },
  warm: { label: "Cald", tone: "warn" },
  cold: { label: "Rece", tone: "info" },
  nurture: { label: "De cultivat", tone: "neutral" },
});

/** Where a lead's employee count or figures came from. */
export const DATA_SOURCE = defineVocab<"anaf" | "mfp" | "listafirme">({
  anaf: { label: "ANAF", tone: "neutral" },
  mfp: { label: "MFP", tone: "neutral" },
  listafirme: { label: "listafirme", tone: "neutral" },
});

/** Data that isn't real (mock audits, mock filings). One word per kind of thing. */
export const MOCK_MARKER = defineVocab<"lead" | "data" | "audit">({
  lead: { label: "Simulat", tone: "warn", hint: "Creat în modul de test, nu dintr-o sursă reală." },
  data: { label: "Date simulate", tone: "warn", hint: "Cifrele sunt generate pentru test, nu preluate de la ANAF." },
  audit: { label: "Din audit simulat", tone: "warn", hint: "Vine dintr-un audit simulat, nu dintr-o discuție reală." },
});
