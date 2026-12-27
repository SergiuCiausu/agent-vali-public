/**
 * "da" / "nu" to a confirmation popup (docs/voice-control-plan.md). Only a
 * whole phrase counts: "da, dar schimbă prețul" confirms nothing. What can't
 * be taken back (an email, an order, a deletion) needs "da, Vali". Pure.
 */
import { foldForSearch } from "./romanian";

/** Assistant tools that email someone outside the firm, order, or delete. A smoke test checks it against the real tools. */
export const GUARDED_TOOLS: ReadonlySet<string> = new Set([
  "sendRequests", "remindSupplier", "sendClarifyQuestions", "sendClarifyAnswers", "sendBatch", "sendEmail", "sendClientEmail", "sendOrder",
  "deleteTodo", "removeRequest", "discardOffer", "removeBatch",
  // Prospecting (docs/commander-plan.md step 6): emails to a company or a contact, and what is gone after.
  "send_outreach_draft", "send_meeting_invite", "send_email_reply", "resend_weekly_report",
  "remove_need_from_lead", "delete_contact_research", "remove_from_lead_list", "merge_contacts",
]);

/** The app's own popups have no tool: their words say what they do. */
export const guardedText = (text: string, danger = false): boolean => danger || /\b(trimi|sterg)/.test(foldForSearch(text));

export type Asked = { guarded: boolean; /** Not answered yet. */ open: boolean };
export type VoiceAnswer =
  /** By position in the popup. `left`: some still need "da, Vali". */
  | { kind: "decide"; decisions: Array<{ index: number; approve: boolean }>; left: boolean }
  /** A yes, but it needs "da, Vali". */
  | { kind: "needsName" }
  /** A yes or no to several changes: which one? */
  | { kind: "which" }
  | { kind: "read" }
  | { kind: "close" }
  | { kind: "none" };

/** How recognition writes the name. */
const NAME = new Set(["vali", "valy", "valli", "wali", "wally", "vally"]);
export const isName = (word: string): boolean => NAME.has(word);
export const wordsOf = (text: string): string[] => foldForSearch(text).replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);

const YES = new Set(["da", "da da", "da da da", "confirm", "confirma", "da confirm", "da confirma", "sigur", "da sigur", "sigur ca da", "de acord", "da de acord", "bine", "da bine", "ok", "okay", "da ok"]);
const NO = new Set(["nu", "nu nu", "nu nu nu", "renunt", "renunta", "nu renunta", "anuleaza", "nu anuleaza", "lasa", "nu lasa", "nu confirm", "nu confirma", "nu multumesc"]);
const READ = new Set(["citeste", "citeste tot", "repeta", "mai spune o data", "ce confirm"]);
const CLOSE = new Set(["inchide", "mai tarziu", "raspund mai tarziu"]);
const NTH: Record<string, number> = {
  prima: 0, primul: 0, "a doua": 1, "al doilea": 1, "a treia": 2, "al treilea": 2, "a patra": 3, "al patrulea": 3, "a cincea": 4, "al cincilea": 4, "a sasea": 5, "al saselea": 5,
};

export function readAnswer(text: string, asked: readonly Asked[]): VoiceAnswer {
  const all = wordsOf(text);
  const named = all.some(isName);
  let said = all.filter((w) => !isName(w)).join(" ").replace(/^te rog /, "").replace(/ te rog$/, "");
  if (READ.has(said)) return { kind: "read" };
  if (CLOSE.has(said)) return { kind: "close" };
  const open = asked.flatMap((a, index) => (a.open ? [{ ...a, index }] : []));
  if (!open.length) return { kind: "none" };

  let which: "all" | number | null = null;
  const everything = /^(.+?) (?:la )?(?:toate|tot)$/.exec(said);
  const nth = Object.keys(NTH).find((n) => said.endsWith(` ${n}`));
  if (everything) {
    which = "all";
    said = everything[1]!;
  } else if (nth) {
    which = NTH[nth]!;
    said = said.slice(0, -nth.length).trim().replace(/ la$/, "");
  }

  const approve = YES.has(said) ? true : NO.has(said) ? false : null;
  if (approve === null) return { kind: "none" };
  if (which === null && open.length > 1) return { kind: "which" };
  const picked = typeof which === "number" ? open.filter((o) => o.index === which) : open;
  if (!picked.length) return { kind: "which" };
  const ready = approve && !named ? picked.filter((p) => !p.guarded) : picked;
  if (!ready.length) return { kind: "needsName" };
  return { kind: "decide", decisions: ready.map((p) => ({ index: p.index, approve })), left: ready.length < picked.length };
}

/** What to say to the popup, read aloud with it. */
export function answerHint(asked: readonly Asked[]): string {
  const open = asked.filter((a) => a.open);
  const guarded = open.some((a) => a.guarded);
  if (open.length > 1) return guarded ? "Spune „da, Vali, la toate” sau „nu la toate”." : "Spune „da la toate” sau „nu la toate”.";
  return guarded ? "Spune „da, Vali” sau „nu”." : "Spune „da” sau „nu”.";
}
