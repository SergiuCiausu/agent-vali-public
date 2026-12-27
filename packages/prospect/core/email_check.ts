/**
 * When an email address needs a paid mailbox check, and whether it may be sent to.
 * Shared by Convex, the CLI and the UI. The rules are pure; `runEmailCheck` takes
 * its services as arguments so it can be tested without Hunter.
 *
 * Discovery and enrich never call Hunter. They save their best guess as "unverified".
 * Only "Draft outreach" spends a check, on the lead's outreach contact, and a live
 * send refuses an address that wasn't cleared.
 */
import { LADDER_LABELS, PRIORITY_LADDER, effectiveGroup, ladderRank, type RoleFacts } from "./role_groups";

export type EmailOrigin = "published" | "guessed_site_pattern" | "guessed_common" | "reply" | "manual";

/** People and companies gave us these addresses, so they aren't checked. */
const TRUSTED: ReadonlySet<string> = new Set(["published", "reply", "manual"]);

const RECHECK_MS = 30 * 24 * 3600 * 1000;

/** The exit code when the check says don't draft. */
export const EMAIL_FAILED_EXIT = 3;

export interface EmailFacts {
  email?: { raw?: string | undefined; normalized: string } | null | undefined;
  email_status?: string | null | undefined;
  email_origin?: string | null | undefined;
  email_checked_email?: string | null | undefined;
  email_checked_at?: string | null | undefined;
  discovery_source?: string | null | undefined;
}

/** Older contacts have no origin, so it's read from where they were found. Unknown means null, which gets checked. */
export function originOf(c: EmailFacts): string | null {
  if (c.email_origin) return c.email_origin;
  if (c.discovery_source === "website") return "published";
  if (c.discovery_source === "email_pattern" || c.discovery_source === "role_inbox") return "guessed_common";
  return null;
}

/** A check belongs to one address, so changing the address clears it. */
function checkedThisAddress(c: EmailFacts): boolean {
  return !!c.email && c.email_checked_email === c.email.normalized;
}

function failed(c: EmailFacts): boolean {
  if (c.email_status !== "invalid") return false;
  return !c.email_checked_email || checkedThisAddress(c);
}

export type EmailPlan = "none" | "check" | "failed";

export function emailPlan(c: EmailFacts, now = Date.now()): EmailPlan {
  if (!c.email) return "none";
  if (failed(c)) return "failed"; // Includes a bounce: never checked again.
  if (TRUSTED.has(originOf(c) ?? "")) return "none";
  if (checkedThisAddress(c)) {
    if (c.email_status === "unverified_catchall") return "none";
    if (c.email_status === "verified" && now - Date.parse(c.email_checked_at ?? "") <= RECHECK_MS) return "none";
  }
  return "check";
}

/** A check older than this is redone before a live first touch (pipeline-50-plan.md, #13). */
export const STALE_CHECK_DAYS = 90;

/** This address was checked, passed, and the check is older than STALE_CHECK_DAYS. */
export function staleCheck(c: EmailFacts, now = Date.now(), maxDays = STALE_CHECK_DAYS): boolean {
  if (!checkedThisAddress(c)) return false;
  if (c.email_status !== "verified" && c.email_status !== "unverified_catchall") return false;
  const at = Date.parse(c.email_checked_at ?? "");
  return !Number.isFinite(at) || now - at > maxDays * 86_400_000;
}

export function emailFailed(c: EmailFacts): boolean {
  return emailPlan(c) === "failed";
}

/** Why a live email can't go to this contact, or null when it can. */
export function sendBlockReason(c: EmailFacts): string | null {
  if (!c.email) return null;
  if (failed(c)) return `${c.email.normalized} nu a trecut verificarea de email. Alegeți alt contact al leadului.`;
  if (TRUSTED.has(originOf(c) ?? "")) return null;
  if (checkedThisAddress(c) && (c.email_status === "verified" || c.email_status === "unverified_catchall")) return null;
  return `${c.email.normalized} este o adresă ghicită, neverificată. Rulați „Redactează mesajele” cu o cheie Hunter setată.`;
}

/** What a bounce writes: the address is dead, and it isn't checked again. */
export function bouncedFields(email: string, now = new Date()) {
  return { email_status: "invalid" as const, email_checked_email: email, email_checked_at: now.toISOString() };
}

/**
 * The send scripts read contacts from local files, but the check's result lives in Convex.
 * Local-only contacts fall back to their own record. If Convex can't be read, nothing is sent.
 */
export async function liveSendBlock(
  contactId: string, local: EmailFacts,
  lookup: (contactId: string) => Promise<{ found: boolean; reason: string | null }>,
): Promise<string | null> {
  try {
    const r = await lookup(contactId);
    return r.found ? r.reason : sendBlockReason(local);
  } catch (err) {
    return `Verificarea emailului nu a putut fi confirmată: ${(err as Error).message}`;
  }
}

// --- which contact outreach goes to -------------------------------------------

export interface OutreachRow extends EmailFacts, RoleFacts {
  chosen_lead_id?: string | null | undefined;
  outreach_picked_at?: string | null | undefined;
  wrong_person_at?: string | null | undefined;
  linkedin_url?: unknown;
  phone_e164?: string | null | undefined;
}

/** Someone said this isn't the right person, and nobody has picked them again since. */
export function isWrongPerson(p: Pick<OutreachRow, "wrong_person_at" | "outreach_picked_at">): boolean {
  return !!p.wrong_person_at && !(p.outreach_picked_at && p.outreach_picked_at > p.wrong_person_at);
}

/**
 * Discovery marks every contact it finds as chosen, so "chosen" alone doesn't name one.
 * A person's pick wins, newest first. Then a contact we can actually write to, highest
 * on the ladder, named people before inboxes. The same contact comes back every time,
 * whatever order the caller listed them in. A wrong person is never picked automatically.
 */
export function pickOutreachContact<T>(rows: T[], leadId: string, read: (row: T) => { id: string; payload: OutreachRow; ts?: string | undefined }): T | null {
  return outreachPick(rows, leadId, read).row;
}

/** How good the address is: verified, then catch-all, then any unchecked one. */
function emailRank(p: OutreachRow): number {
  if (!p.email || failed(p)) return 0;
  if (p.email_status === "verified") return 3;
  if (p.email_status === "unverified_catchall" || p.email_status === "catch_all") return 2;
  return 1;
}

const SENIORITY_RANK: Record<string, number> = { owner: 1, director: 3, head: 3, manager: 2, senior: 1 };

function seniorityOf(p: OutreachRow & { title?: string | null }): string | null {
  if (p.seniority) return p.seniority;
  const t = (p.title ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/\b(director|head of|ceo|coo|cto|chief)\b/.test(t)) return "director";
  if (/\b(manager|sef|coordonator|responsabil|supervisor|inginer sef)\b/.test(t)) return "manager";
  return null;
}

export interface OutreachPickResult<T> {
  row: T | null;
  /** True when nobody chose this contact: the ranking did (pipeline-50-plan.md, #11). */
  auto: boolean;
  /** Why the ranking chose it, for "ales automat": "Șef mentenanță · email verificat". */
  reason: string | null;
}

/**
 * Who outreach goes to. A person's choice always wins (`outreach_picked_at`).
 * Otherwise, in order: a contact chosen for this lead, one that can be reached,
 * the role ladder (role_groups.ts), the best email, seniority, then the newest.
 */
export function outreachPick<T>(rows: T[], leadId: string, read: (row: T) => { id: string; payload: OutreachRow; ts?: string | undefined }): OutreachPickResult<T> {
  const rank = (r: T) => {
    const { id, payload: p, ts } = read(r);
    const sen = seniorityOf(p as OutreachRow & { title?: string | null });
    return {
      picked: p.outreach_picked_at ?? "",
      chosen: p.chosen_lead_id === leadId ? 1 : 0,
      usable: (p.email && !failed(p)) || p.linkedin_url || p.phone_e164 ? 1 : 0,
      rung: (ladderRank(p) ?? PRIORITY_LADDER.length) + (p.kind === "role_inbox" ? 0.5 : 0),
      email: emailRank(p),
      seniority: sen ? SENIORITY_RANK[sen] ?? 0 : 0,
      ts: ts ?? "",
      id,
    };
  };
  const best = rows.filter(r => !isWrongPerson(read(r).payload)).sort((x, y) => {
    const a = rank(x), b = rank(y);
    return b.picked.localeCompare(a.picked) || b.chosen - a.chosen || b.usable - a.usable || a.rung - b.rung
      || b.email - a.email || b.seniority - a.seniority || b.ts.localeCompare(a.ts) || a.id.localeCompare(b.id);
  })[0] ?? null;
  if (!best) return { row: null, auto: false, reason: null };
  const p = read(best).payload;
  if (p.outreach_picked_at) return { row: best, auto: false, reason: null };
  const group = effectiveGroup(p);
  const parts = [
    p.kind === "role_inbox" ? "adresă de departament" : group && group in LADDER_LABELS ? LADDER_LABELS[group as keyof typeof LADDER_LABELS] : "cel mai potrivit rol găsit",
    emailRank(p) === 3 ? "email verificat" : emailRank(p) === 2 ? "email pe domeniu catch-all" : emailRank(p) === 1 ? "email neverificat încă" : p.linkedin_url ? "doar LinkedIn" : p.phone_e164 ? "doar telefon" : null,
  ].filter(Boolean);
  return { row: best, auto: true, reason: parts.join(" · ") };
}

// --- the check ----------------------------------------------------------------

export interface CheckServices {
  /** Hunter or Reacher is set up. */
  verifierSet: boolean;
  acceptsMail(domain: string): Promise<boolean>;
  /** Hunter already said this domain accepts everything. */
  knownCatchAll(domain: string): Promise<boolean>;
  rememberCatchAll(domain: string): Promise<void>;
  verify(email: string): Promise<{ status: string; catchAll: boolean }>;
  /** The next likely addresses for this person, best first. */
  alternatives(domain: string): string[];
}

export interface CheckOutcome {
  result: "clear" | "failed" | "unchecked";
  reason: string;
  /** Fields to save on the contact, or null when nothing changed. */
  patch: (Partial<EmailFacts> & { has_email?: boolean }) | null;
  /** Paid checks spent. */
  checks: number;
}

/** `force` redoes a passed check (pipeline-50-plan.md, #13: a check older than 90 days, before a live first touch). */
export async function runEmailCheck(c: EmailFacts, s: CheckServices, now = new Date(), force = false): Promise<CheckOutcome> {
  const planned = emailPlan(c, now.getTime());
  const plan = force && planned === "none" && checkedThisAddress(c) ? "check" : planned;
  if (!c.email) return { result: "clear", reason: "no_email", patch: null, checks: 0 };
  if (plan === "failed") return { result: "failed", reason: "already_failed", patch: null, checks: 0 };
  if (plan === "none") return { result: "clear", reason: "no_check_needed", patch: null, checks: 0 };

  const email = c.email.normalized;
  const domain = email.split("@")[1] ?? "";
  const stamp = (address: string, status: string) => ({
    email_status: status, email_checked_email: address, email_checked_at: now.toISOString(),
  });

  if (!(await s.acceptsMail(domain))) {
    return { result: "failed", reason: "no_mail_server", patch: stamp(email, "invalid"), checks: 0 };
  }
  if (await s.knownCatchAll(domain)) {
    return { result: "clear", reason: "catch_all_domain", patch: stamp(email, "unverified_catchall"), checks: 0 };
  }
  if (!s.verifierSet) return { result: "unchecked", reason: "no_verifier", patch: null, checks: 0 };

  const r = await s.verify(email);
  if (r.catchAll) {
    await s.rememberCatchAll(domain);
    return { result: "clear", reason: "catch_all_domain", patch: stamp(email, "unverified_catchall"), checks: 1 };
  }
  if (r.status === "verified") return { result: "clear", reason: "verified", patch: stamp(email, "verified"), checks: 1 };
  // Hunter was down, or couldn't tell. Nothing is saved, and a live send stays blocked.
  if (r.status !== "invalid") return { result: "unchecked", reason: "no_answer", patch: null, checks: 1 };

  // A common-pattern guess gets one more try. A pattern seen on the company's own site doesn't.
  if (originOf(c) !== "guessed_site_pattern") {
    const next = s.alternatives(domain).find((x) => x !== email);
    if (next) {
      const second = await s.verify(next);
      if (second.status === "verified") {
        return {
          result: "clear", reason: "verified_alternative", checks: 2,
          patch: { ...stamp(next, "verified"), email: { raw: next, normalized: next }, has_email: true },
        };
      }
      return { result: "failed", reason: "invalid", patch: stamp(email, "invalid"), checks: 2 };
    }
  }
  return { result: "failed", reason: "invalid", patch: stamp(email, "invalid"), checks: 1 };
}
