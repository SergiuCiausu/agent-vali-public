/**
 * Outreach batches (docs/outreach-plan.md, step 3): the pieces typed or
 * pasted for a batch, and what blocks or warns on each email before sending.
 * Pure and deterministic, no Claude.
 */
import { cleanNeedItem } from "./need_items";
import { DAY_MS } from "./days";

export const OUTREACH_MAX_EMAILS = 200;
export const OUTREACH_MAX_ITEMS = 40;
/** A supplier asked less than this long ago gets a warning. */
export const RECENT_ASK_DAYS = 7;

export type OutreachItem = { description: string; qty: number | null; unit: string | null; specs: string | null; code: string | null };

/** Pieces typed or pasted for a batch. Same cleaning as the deal's pieces, plus a part code. */
export function cleanOutreachItems(raw: Array<Partial<Record<keyof OutreachItem, unknown>>>): OutreachItem[] {
  const out: OutreachItem[] = [];
  for (const r of raw) {
    const it = cleanNeedItem(r);
    if (!it) continue;
    const code = String(r.code ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || null;
    out.push({ description: it.description, qty: it.qty, unit: it.unit, specs: it.specs, code });
    if (out.length >= OUTREACH_MAX_ITEMS) break;
  }
  return out;
}

export type IssueInput = {
  id: string;
  to: string | null;
  excluded: boolean;
  status: string;
  renderErrors: string[];
  /** This supplier already has a request out on the batch's deal. */
  askedOnDeal: boolean;
  /** Edited by hand before the batch's template or pieces last changed. */
  staleEdit: boolean;
  /** When the caller last asked this supplier for prices (any deal or batch), if ever. */
  lastAskedAt: number | null;
};

export type EmailIssues = { blocking: string[]; warnings: string[] };

/**
 * Blocking problems stop that one email from going out; warnings only show.
 * Excluded emails and emails already out get no issues. Two suppliers with
 * the same address: the first one keeps it, the next ones are blocked.
 */
export function outreachIssues(emails: IssueInput[], now: number): Record<string, EmailIssues> {
  const out: Record<string, EmailIssues> = {};
  const seen = new Set<string>();
  for (const e of emails) {
    const issues: EmailIssues = { blocking: [], warnings: [] };
    out[e.id] = issues;
    if (e.excluded || (e.status !== "draft" && e.status !== "failed")) continue;
    const to = e.to?.trim().toLowerCase() || null;
    if (!to) issues.blocking.push("Furnizorul nu are adresă de email.");
    else if (seen.has(to)) issues.blocking.push(`Adresa ${to} e deja la alt furnizor din listă.`);
    if (to) seen.add(to);
    issues.blocking.push(...e.renderErrors);
    if (e.staleEdit) issues.warnings.push("Ai editat emailul înainte să schimbi șablonul sau piesele: verifică-l sau readu-l la șablon.");
    if (e.askedOnDeal) issues.warnings.push("I-ai cerut deja ofertă pe această oportunitate.");
    if (e.lastAskedAt !== null && now - e.lastAskedAt < RECENT_ASK_DAYS * DAY_MS) {
      const days = Math.floor((now - e.lastAskedAt) / DAY_MS);
      issues.warnings.push(days === 0 ? "I-ai cerut ofertă azi." : days === 1 ? "I-ai cerut ofertă ieri." : `I-ai cerut ofertă acum ${days} zile.`);
    }
  }
  return out;
}
