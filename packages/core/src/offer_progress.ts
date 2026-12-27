/**
 * "O ofertă de la fiecare": where each supplier asked on a deal stands, piece
 * by piece, what to do next with it, and when every expected answer is in so
 * the offers can be compared (offers.compare ranks them).
 */
import { replyDeadline } from "./quote_rules";

export type ProgressRfq = {
  id: string;
  providerId: string;
  provider: string;
  channel: "email" | "phone" | "whatsapp" | "web";
  status: string;
  sentDay: string | null;
  itemIds: string[];
  /** The request's open details loop (clarify.ts), when it has one. */
  /** "Site" requests: pieces the supplier's site doesn't have. */
  notOnSite?: string[];
  details?: "awaiting_supplier" | "awaiting_client" | "to_supplier" | null;
};
export type ProgressQuote = { providerId: string; needItemId: string; status: string };

/** One supplier × piece cell. */
export type CellState = "draft" | "waiting" | "late" | "to_check" | "priced" | "declined" | "details";
/** The supplier as a whole. */
/** `site`: a "Site" request, a price still to look up. */
export type SupplierState = "site" | "draft" | "failed" | "waiting" | "late" | "to_check" | "partial" | "done" | "declined" | "needs_details" | "offer_to_send";
export type NextStep = "send" | "resend" | "remind" | "call" | "whatsapp" | "check_site" | "review" | "wait" | "none" | "fill_details" | "send_offer_request";

const OUT = new Set(["sending", "sent", "unknown", "answered", "declined", "no_reply"]);
const WAITING = new Set(["sent", "unknown", "sending"]);
const NO_OFFER = new Set(["declined", "no_reply"]);

export type SupplierProgress = {
  rfqId: string;
  providerId: string;
  provider: string;
  channel: ProgressRfq["channel"];
  state: SupplierState;
  next: NextStep;
  deadline: string | null;
  cells: Array<{ itemId: string; state: CellState }>;
};

export type OfferProgress = {
  suppliers: SupplierProgress[];
  /** Requests that left (not drafts). */
  asked: number;
  /** Of those, the ones whose answer is complete (every price in, or they said no). */
  done: number;
  waiting: number;
  late: number;
  toCheck: number;
  /** Pieces with at least one confirmed price. */
  pricedItems: number;
  items: number;
  /** Every request that left has its answer: time to compare. */
  allIn: boolean;
  /** At least one confirmed price: compareQuotes has something to rank. */
  canCompare: boolean;
};

function remindStep(channel: ProgressRfq["channel"]): NextStep {
  return channel === "email" ? "remind" : channel === "phone" ? "call" : channel === "whatsapp" ? "whatsapp" : "check_site";
}

export function offerProgress(itemIds: readonly string[], rfqs: readonly ProgressRfq[], quotes: readonly ProgressQuote[], today: string): OfferProgress {
  const live = new Set(itemIds);
  const confirmed = new Set(quotes.filter((q) => q.status === "confirmed").map((q) => `${q.providerId}|${q.needItemId}`));
  const proposed = new Set(quotes.filter((q) => q.status === "proposed").map((q) => `${q.providerId}|${q.needItemId}`));

  const suppliers = rfqs.map((r): SupplierProgress => {
    const mine = r.itemIds.filter((i) => live.has(i));
    const deadline = r.sentDay ? replyDeadline(r.sentDay) : null;
    const late = WAITING.has(r.status) && !!deadline && deadline <= today;
    // It answered with questions: we owe it the details, it hasn't refused anything.
    const collecting = r.details === "awaiting_client" || r.details === "to_supplier";
    const cells = mine.map((itemId): { itemId: string; state: CellState } => {
      const k = `${r.providerId}|${itemId}`;
      if (confirmed.has(k)) return { itemId, state: "priced" };
      if (proposed.has(k)) return { itemId, state: "to_check" };
      if (NO_OFFER.has(r.status) || r.notOnSite?.includes(itemId)) return { itemId, state: "declined" };
      if (!OUT.has(r.status)) return { itemId, state: "draft" };
      if (collecting) return { itemId, state: "details" };
      return { itemId, state: late ? "late" : "waiting" };
    });
    const priced = cells.filter((c) => c.state === "priced").length;
    const checking = cells.some((c) => c.state === "to_check");
    let state: SupplierState;
    let next: NextStep;
    if (r.channel === "web" && !OUT.has(r.status)) [state, next] = checking ? ["to_check", "review"] : ["site", "check_site"];
    else if (r.status === "draft") [state, next] = ["draft", "send"];
    else if (r.status === "failed") [state, next] = ["failed", "resend"];
    else if (NO_OFFER.has(r.status) && !priced) [state, next] = ["declined", "none"];
    else if (checking) [state, next] = ["to_check", "review"];
    else if (cells.length > 0 && priced === cells.length) [state, next] = ["done", "none"];
    else if (r.details === "awaiting_client") [state, next] = ["needs_details", "fill_details"];
    else if (r.details === "to_supplier") [state, next] = ["offer_to_send", "send_offer_request"];
    // It only said it got the email: still waiting for its questions or its price.
    else if (r.details === "awaiting_supplier" && r.status === "answered" && !priced) [state, next] = ["waiting", "wait"];
    // Answered with prices for some pieces only: they don't offer the rest.
    else if (r.status === "answered" || NO_OFFER.has(r.status)) [state, next] = [priced ? "partial" : "declined", "none"];
    else if (late) [state, next] = ["late", remindStep(r.channel)];
    else [state, next] = ["waiting", "wait"];
    return { rfqId: r.id, providerId: r.providerId, provider: r.provider, channel: r.channel, state, next, deadline, cells };
  });

  const left = new Set(rfqs.filter((r) => OUT.has(r.status)).map((r) => r.id));
  const out = suppliers.filter((s) => left.has(s.rfqId));
  const doneStates = new Set<SupplierState>(["done", "partial", "declined"]);
  const pricedItems = itemIds.filter((i) => quotes.some((q) => q.needItemId === i && q.status === "confirmed")).length;
  return {
    suppliers,
    asked: out.length,
    done: out.filter((s) => doneStates.has(s.state)).length,
    waiting: out.filter((s) => s.state === "waiting").length,
    late: out.filter((s) => s.state === "late").length,
    // Also prices read on a site, before that request is closed.
    toCheck: suppliers.filter((s) => s.state === "to_check").length,
    pricedItems,
    items: itemIds.length,
    allIn: out.length > 0 && out.every((s) => doneStates.has(s.state)),
    canCompare: pricedItems > 0,
  };
}

/** A short, polite reminder for a request that's still unanswered. */
export function reminderEmail(c: { subject: string | null; contactPerson: string | null; sentDayText: string; items: string[]; sender: string }): { subject: string; body: string } {
  const subject = c.subject ? (/^re:/i.test(c.subject) ? c.subject : `Re: ${c.subject}`) : "Revenire: cerere de ofertă";
  const list = c.items.slice(0, 12).map((i) => `- ${i}`).join("\n");
  const more = c.items.length > 12 ? `\n- și încă ${c.items.length - 12} poziții din cererea inițială` : "";
  const body = [
    c.contactPerson ? `Bună ziua, ${c.contactPerson},` : "Bună ziua,",
    "",
    `Revin cu cererea de ofertă trimisă pe ${c.sentDayText} pentru:`,
    list + more,
    "",
    "Ne puteți trimite prețul, termenul de livrare și costul transportului? Dacă nu aveți una dintre poziții, ne ajută să știm și asta.",
    "",
    "Mulțumesc,",
    c.sender,
  ].join("\n");
  return { subject: subject.slice(0, 200), body };
}
