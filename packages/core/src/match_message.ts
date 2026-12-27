/**
 * Which deal an incoming email belongs to (plan.md §6b). Pure, tested.
 *
 * Order: thread (our Gmail thread id, or a Message-ID we sent named in
 * In-Reply-To / References) → exact sender address of a supplier we asked →
 * a client contact (stage 4, M8) → nothing. A sender at the same company
 * domain as a supplier counts, unless it's a public mail domain. Several
 * open requests for the same supplier: the newest one wins, and the user can
 * move the message.
 */

export type RfqTarget = {
  rfqId: string;
  dealId: string;
  providerId: string;
  /** The supplier's addresses. */
  emails: string[];
  sentAt: number;
  gmailThreadId: string | null;
  rfcMessageId: string | null;
};

export type ClientTarget = { dealId: string; email: string; since: number };

export type Inbound = {
  fromEmail: string;
  threadId: string | null;
  inReplyTo: string | null;
  references: string | null;
  dateMs: number;
};

export type MessageMatch =
  | { kind: "rfq"; how: "thread" | "address" | "domain"; target: RfqTarget }
  | { kind: "client"; dealIds: string[] }
  | null;

export const PUBLIC_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.ro", "hotmail.com", "outlook.com", "live.com", "icloud.com",
  "proton.me", "protonmail.com", "mail.com", "gmx.com", "gmx.net", "aol.com",
]);

export const domainOf = (email: string): string => email.slice(email.lastIndexOf("@") + 1).toLowerCase();

const newestFirst = (a: RfqTarget, b: RfqTarget) => b.sentAt - a.sentAt;

export function matchMessage(m: Inbound, rfqs: RfqTarget[], clients: ClientTarget[] = []): MessageMatch {
  const from = m.fromEmail.trim().toLowerCase();
  // A reply can't predate the request (allow a minute of clock skew).
  const live = rfqs.filter((t) => m.dateMs >= t.sentAt - 60_000).sort(newestFirst);
  const ids = `${m.inReplyTo ?? ""} ${m.references ?? ""}`;
  const byThread = live.find(
    (t) => (!!t.gmailThreadId && t.gmailThreadId === m.threadId) || (!!t.rfcMessageId && ids.includes(t.rfcMessageId)),
  );
  if (byThread) return { kind: "rfq", how: "thread", target: byThread };
  if (!from.includes("@")) return null;
  const byAddress = live.find((t) => t.emails.some((e) => e.toLowerCase() === from));
  if (byAddress) return { kind: "rfq", how: "address", target: byAddress };
  const domain = domainOf(from);
  if (!PUBLIC_DOMAINS.has(domain)) {
    const byDomain = live.find((t) => t.emails.some((e) => domainOf(e) === domain));
    if (byDomain) return { kind: "rfq", how: "domain", target: byDomain };
  }
  const dealIds = [...new Set(clients.filter((c) => c.email.toLowerCase() === from && m.dateMs >= c.since).map((c) => c.dealId))];
  return dealIds.length ? { kind: "client", dealIds } : null;
}

/**
 * Gmail searches that name only the people we wrote to, so unrelated mail is never listed.
 * Suppliers are searched by company domain; clients (`exact`) by their address only.
 */
export function gmailSearchQueries(emails: string[], days = 3, batchSize = 25, exact = false): string[] {
  const terms = new Set<string>();
  for (const e of emails) {
    const email = e.trim().toLowerCase();
    if (!email.includes("@")) continue;
    const d = domainOf(email);
    terms.add(exact || PUBLIC_DOMAINS.has(d) ? email : `@${d}`);
  }
  const all = [...terms].sort();
  const out: string[] = [];
  for (let i = 0; i < all.length; i += batchSize) {
    out.push(`in:inbox newer_than:${days}d -from:me from:(${all.slice(i, i + batchSize).join(" OR ")})`);
  }
  return out;
}

export type AutoHeaders = {
  fromEmail: string;
  subject: string;
  autoSubmitted: string | null;
  xAutoreply: string | null;
  precedence: string | null;
};

const AUTO_SUBJECT = /^\s*(out of office|automatic reply|auto.?reply|autoresponse|r[ăa]spuns automat|absen[țt][ăa]|[iî]n concediu|undeliverable|delivery status notification)\b/i;
const SYSTEM_SENDER = /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply)@/i;

/** Out-of-office and delivery notices. They aren't the supplier answering. */
export function isAutoReply(h: AutoHeaders): boolean {
  if (SYSTEM_SENDER.test(h.fromEmail)) return true;
  if (h.autoSubmitted && h.autoSubmitted.trim().toLowerCase() !== "no") return true;
  if (h.xAutoreply) return true;
  if (/auto_reply/i.test(h.precedence ?? "")) return true;
  return AUTO_SUBJECT.test(h.subject);
}

/** What a supplier email is (plan.md §6b). The user confirms the label. */
export const MESSAGE_LABELS = ["quote", "confirmation", "shipping", "invoice", "delay", "other"] as const;
export type MessageLabel = (typeof MESSAGE_LABELS)[number];

export const MESSAGE_LABEL_RO: Record<MessageLabel, string> = {
  quote: "Ofertă de preț",
  confirmation: "Confirmare de comandă",
  shipping: "Aviz de expediere",
  invoice: "Factură",
  delay: "Întârziere / problemă",
  other: "Altceva",
};
