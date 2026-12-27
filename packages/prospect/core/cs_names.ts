/**
 * Name, title and email helpers for the contact-source waterfall.
 * Pure functions only, so both the Node action and the default-runtime
 * mutation can import them.
 */

export function stripDiacritics(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[șşŞȘ]/g, m => (m === m.toLowerCase() ? "s" : "S"))
    .replace(/[țţŢȚ]/g, m => (m === m.toLowerCase() ? "t" : "T"));
}

/** Same rules as convex/leadUpsert.ts → normalizePersonName, so dedup keys line up. */
export function normalizePersonName(raw: string): string {
  return raw.toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/\b(dr|ing|prof|dna?|dnul)\.?\b/g, "")
    .replace(/[^\p{L} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function nameSlug(fullName: string): string {
  return normalizePersonName(fullName).replace(/\s+/g, "-");
}

export function normalizeDomain(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return raw.toLowerCase().trim()
    .replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[/?#].*$/, "") || null;
}

export function normalizeLinkedIn(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/linkedin\.com\/in\/([^/?#]+)/i);
  return m ? `linkedin.com/in/${decodeURIComponent(m[1]!).toLowerCase()}` : null;
}

export function splitName(fullName: string): { first: string | null; last: string | null } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: null, last: null };
  if (parts.length === 1) return { first: parts[0]!, last: null };
  return { first: parts[0]!, last: parts.slice(1).join(" ") };
}

// --- Email patterns (source #3) ----------------------------------------------

export type EmailPattern =
  | "first.last" | "firstlast" | "f.last" | "flast" | "first" | "last.first" | "first_last" | "first-last" | "last";

export const PATTERN_ORDER: EmailPattern[] = [
  "first.last", "firstlast", "f.last", "first", "flast", "last.first", "first_last", "first-last", "last",
];

function emailPart(s: string): string {
  return stripDiacritics(s).toLowerCase().replace(/[^a-z]/g, "");
}

/**
 * Romanian names are often written "SURNAME Given" in registries. We can't
 * tell the order apart reliably, so candidates are generated for both.
 */
function nameOrders(fullName: string): Array<{ f: string; l: string }> {
  const parts = normalizePersonName(fullName).split(" ").map(emailPart).filter(Boolean);
  if (parts.length < 2) return parts.length ? [{ f: parts[0]!, l: "" }] : [];
  const a = { f: parts[0]!, l: parts[parts.length - 1]! };
  const b = { f: parts[parts.length - 1]!, l: parts[0]! };
  // Registries write the surname in capitals first ("POPESCU Ion"): given name is then last.
  const raw = fullName.trim().split(/\s+/);
  const isCaps = (w: string | undefined) => !!w && w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase();
  const surnameFirst = isCaps(raw[0]) && !isCaps(raw[raw.length - 1]);
  return surnameFirst ? [b, a] : [a, b];
}

export function applyPattern(p: EmailPattern, f: string, l: string): string | null {
  if (!f) return null;
  if (!l && p !== "first") return null;
  switch (p) {
    case "first.last": return `${f}.${l}`;
    case "firstlast": return `${f}${l}`;
    case "f.last": return `${f[0]}.${l}`;
    case "flast": return `${f[0]}${l}`;
    case "first": return f;
    case "last.first": return `${l}.${f}`;
    case "first_last": return `${f}_${l}`;
    case "first-last": return `${f}-${l}`;
    case "last": return l;
  }
}

/** Candidate addresses for a person, most common Romanian SME patterns first. */
export function emailCandidates(fullName: string, domain: string, max = 6): string[] {
  const out: string[] = [];
  for (const p of PATTERN_ORDER) {
    for (const o of nameOrders(fullName)) {
      const local = applyPattern(p, o.f, o.l);
      const e = local ? `${local}@${domain}` : null;
      if (e && !out.includes(e)) out.push(e);
    }
  }
  return out.slice(0, max);
}

/** Learn the domain's pattern from a known (name, email) pair, if one matches. */
export function detectPattern(fullName: string, email: string): EmailPattern | null {
  const [local, dom] = email.toLowerCase().split("@");
  if (!local || !dom) return null;
  // Patterns outer, name orders inner: "ion.popescu" for "POPESCU Ion" reads as
  // first.last (given name first), not last.first.
  for (const p of PATTERN_ORDER) {
    for (const o of nameOrders(fullName)) {
      if (applyPattern(p, o.f, o.l) === local) return p;
    }
  }
  return null;
}

export function emailFromPattern(p: EmailPattern, fullName: string, domain: string): string[] {
  return nameOrders(fullName)
    .map(o => applyPattern(p, o.f, o.l))
    .filter((x): x is string => !!x)
    .map(local => `${local}@${domain}`);
}

/** Generic inboxes that never belong to one person. */
export function isRoleLocalPart(local: string, roleLocals: string[]): boolean {
  const l = local.toLowerCase();
  return roleLocals.includes(l) || /^(office|contact|info|sales|vanzari|comenzi|secretariat|receptie|hr|jobs|cariere|marketing|suport|support|admin|noreply|no-reply)$/.test(l);
}

// --- Titles → role groups -----------------------------------------------------

export type TitlesConfig = Record<string, { en?: string[]; ro?: string[] }>;

function titleKey(s: string): string {
  return stripDiacritics(s).toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Map a free-text job title to a role group from config/factory_titles.json.
 * Longest matching vocabulary entry wins, so "director tehnic" beats "director".
 */
export function roleGroupFor(title: string | null | undefined, titles: TitlesConfig): string | null {
  if (!title) return null;
  const t = ` ${titleKey(title)} `;
  let best: { group: string; len: number } | null = null;
  for (const [group, vocab] of Object.entries(titles)) {
    for (const term of [...(vocab.en ?? []), ...(vocab.ro ?? [])]) {
      const k = titleKey(term);
      if (k && t.includes(` ${k} `) && (!best || k.length > best.len)) best = { group, len: k.length };
    }
  }
  return best?.group ?? null;
}

/** First N titles of a group, Romanian first, for search queries. */
export function queryTitles(titles: TitlesConfig, group: string, n: number): string[] {
  const v = titles[group];
  if (!v) return [];
  return [...(v.ro ?? []).slice(0, n), ...(v.en ?? []).slice(0, Math.max(1, Math.floor(n / 2)))];
}

/** Company name without legal suffix, for search queries ("ALFA PROD SRL" → "Alfa Prod"). */
export function searchableCompanyName(raw: string): string {
  return raw
    .replace(/(^|[\s,])(s\.?\s?r\.?\s?l\.?(-?d)?|s\.?\s?a\.?|s\.?\s?n\.?\s?c\.?|p\.?\s?f\.?\s?a\.?)(?=[\s,]|$)/gi, " ")
    .replace(/["„”]/g, "")
    .replace(/[\s,.-]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}
