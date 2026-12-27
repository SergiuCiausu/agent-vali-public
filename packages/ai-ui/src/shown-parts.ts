/**
 * Which tool calls of an answer become cards (docs/card-scope-plan.md §2C). The
 * assistant also reads to find an id or to check something; drawn as cards,
 * those looked like the answer.
 *
 * card: shown. row: a lookup made on the way to a change, or a wider list than
 * the card already shown: one line that opens it. Not in the map: not shown
 * (the same card again, or an error meant for the model).
 *
 * Steps are not shown either: they are the status line while the answer runs
 * (StepLine), then gone. A step is a call still running, a read without a card
 * of its own (the model reads it, the user reads the model's answer), a read that
 * found nothing, an error the model got past with another call, and a dry run
 * followed by the real one.
 */
import { WRITE_TOOLS, hasCard as ownCard, shownOf } from "./tool-part";
import type { ToolPartState, UiMessage } from "./use-chat";

/** The card before one of these is what the user reads before confirming: it stays open. */
const SENDS: ReadonlySet<string> = new Set(["sendRequests", "sendEmail", "sendClientEmail", "sendClarifyQuestions", "sendClarifyAnswers", "sendOrder", "sendBatch", "remindSupplier"]);

type View = { of: string; items: Set<string> | null };
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const ids = (v: unknown, key: string) => (Array.isArray(v) ? v.flatMap((x: Record<string, unknown> | null) => str(x?.[key]) ?? []) : []);

/** What a read shows: of which record, and which of its pieces (null = all). From the result, so old conversations have it too. */
export function viewOf(tool: string, data: unknown): View | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  const of = str(d.rfqId) ?? str(d.batchId) ?? str(d.dealId);
  if (!of) return null;
  const focus = Array.isArray(d.focus) ? d.focus.flatMap((x) => str(x) ?? []) : [];
  // Lists of pieces, as the card has them; `total` says whether that's all of them.
  const listed = tool === "getWebSearchResults" ? ids(d.items, "needItemId") : tool === "matchProvidersForDeal" ? ids(d.items, "id") : tool === "getSiteProducts" ? ids(d.pieces, "needItemId") : null;
  const some = listed ? (typeof d.total === "number" && listed.length >= d.total ? null : listed) : str(d.needItemId) ? [str(d.needItemId)!] : focus.length ? focus : null;
  return { of: `${tool}|${of}`, items: some && new Set(some) };
}

const same = (a: View, b: View) => a.of === b.of && (a.items === b.items || (!!a.items && !!b.items && a.items.size === b.items.size && [...a.items].every((x) => b.items!.has(x))));
/** `a` has everything `b` has, and more. */
const wider = (a: View, b: View) => a.of === b.of && !same(a, b) && (!a.items || (!!b.items && [...b.items].every((x) => a.items!.has(x))));

export type Shows = Map<string, "card" | "row">;

/** Whether a tool's result has a card of its own. The host app adds its panels to this package's cards. */
export type HasCard = (name: string, data: unknown) => boolean;

/** Counts that say how much a result found. */
const COUNTS = ["total", "shown", "matched", "count"] as const;

/** A result that found nothing: its counts are 0 and it has no rows (lists of records). Lists of plain values, like codes, aren't rows. */
export function isEmptyResult(data: unknown): boolean {
  if (Array.isArray(data)) return data.length === 0;
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  const counts = COUNTS.filter((k) => typeof d[k] === "number");
  if (!counts.length || counts.some((k) => (d[k] as number) > 0)) return false;
  return !Object.values(d).some((v) => Array.isArray(v) && v.some((x) => !!x && typeof x === "object"));
}

/** A dry run, then the real thing: once the real one went ahead, its own line and card say it all. */
const DRY_RUNS: Readonly<Record<string, string>> = { preview_template_discovery: "start_discovery" };
const wentAhead = (p: ToolPartState) => p.state === "done" || p.state === "running" || (p.state === "chosen" && !!p.approve);

/** A call that is only a step on the way, not something to keep on screen (see the top of this file). */
function isStep(p: ToolPartState, later: ToolPartState[], hasCard: HasCard): boolean {
  if (p.state === "running") return true;
  // The model tried something else after it: it got past the error. A change only when it tried the same change again.
  if (p.state === "error") return later.some((x) => !WRITE_TOOLS.has(p.name) || x.name === p.name);
  if (p.state !== "done" || WRITE_TOOLS.has(p.name)) return false;
  if (isEmptyResult(p.data) || !hasCard(p.name, p.data)) return true;
  const real = DRY_RUNS[p.name];
  return !!real && later.some((x) => x.name === real && wentAhead(x));
}

/**
 * For every tool call of the conversation. An answer is everything up to the user's next message.
 * `hasCard`: the host's own cards and panels too (the web app's appHasCard); this package's cards by default.
 */
export function shownParts(messages: UiMessage[], hasCard: HasCard = ownCard): Shows {
  const out: Shows = new Map();
  let turn: ToolPartState[] = [];
  const close = () => {
    const parts = turn.filter((p, i) => !(p.state === "error" && p.quiet) && !isStep(p, turn.slice(i + 1), hasCard));
    const views = parts.map((p) => {
      if (p.state !== "done") return null;
      const s = shownOf(p);
      return s ? viewOf(s.tool, s.data) : WRITE_TOOLS.has(p.name) ? null : viewOf(p.name, p.data);
    });
    parts.forEach((p, i) => {
      if (WRITE_TOOLS.has(p.name) || p.state !== "done") return void out.set(p.id, "card");
      const v = views[i];
      const others = views.flatMap((o, j) => (o && j !== i ? [{ view: o, after: j > i, change: WRITE_TOOLS.has(parts[j]!.name) }] : []));
      // The same card: a change's own one stays, else the last read.
      if (v && others.some((o) => same(o.view, v) && (o.change || o.after))) return;
      const next = parts.slice(i + 1).filter((x) => WRITE_TOOLS.has(x.name));
      const lookup = next.length > 0 && !next.some((x) => SENDS.has(x.name));
      const more = !!v && others.some((o) => o.change && wider(v, o.view));
      out.set(p.id, lookup || more ? "row" : "card");
    });
    turn = [];
  };
  for (const m of messages) {
    if (m.role === "user") close();
    else turn.push(...m.parts.filter((p): p is ToolPartState => p.type === "tool"));
  }
  close();
  return out;
}
