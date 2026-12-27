/**
 * The details loop (docs/supplier-requests-plan.md B; it started with
 * equipment, to-be-built-14-dec.md): before a product can be priced, its
 * supplier says what it needs to know. Each detail comes from the need, from
 * the user, or from the client (one email per deal, the questions of every
 * supplier together). When none is missing the offer request goes out with
 * the answers; the supplier may ask again, at most MAX_ROUNDS rounds. Pure: texts, de-duplication, the next step. Convex side: convex/clarify.ts.
 *
 * Nothing is sent by the app on its own: every email here is a draft the user
 * sends ("Trimite"), like every other email in the app.
 */
import { foldForSearch } from "./romanian";
import { greeting, itemText, type RfqItem } from "./rfq_text";
import { addWorkingDays } from "./working_days";

/** Times a supplier may come back with questions before the price request goes out anyway. */
export const MAX_ROUNDS = 2;
/** Working days the client has to answer before the app suggests going on without the answers. */
export const CLIENT_WAIT_DAYS = 3;

/** Where an answer (or a proposed one) comes from. */
export type AnswerSource = "need" | "user" | "client" | "other";
export type Suggestion = { text: string; source: "need" | "other" };
export type ClarifyQuestion = {
  id: string;
  text: string;
  round: number;
  answer: string | null;
  askedAt: number | null;
  /** The product it is about; null = all of them (or from before it was kept). */
  needItemId?: string | null;
  answerSource?: AnswerSource | null;
  /** An answer found by the app, waiting for the user's yes. */
  suggestion?: Suggestion | null;
};

/** The details still missing before the offer request: a proposed answer counts only once the user confirms it. */
export const missingDetails = <Q extends { answer: string | null }>(questions: readonly Q[]): Q[] => questions.filter((q) => !q.answer?.trim());

/** One question about one product: the same words about another product are another question. */
export const questionKey = (q: { text: string; needItemId?: string | null }): string => `${fold(q.text)}|${q.needItemId ?? ""}`;

/** Questions with their product, each once; empty ones left out. */
export function cleanQuestions<Q extends { text: string; needItemId?: string | null }>(questions: readonly Q[], known: ReadonlySet<string> = new Set()): Q[] {
  const seen = new Set(known);
  const out: Q[] = [];
  for (const q of questions) {
    const text = q.text.replace(/\s+/g, " ").trim();
    const key = questionKey({ text, needItemId: q.needItemId });
    if (!text || key.startsWith("|") || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...q, text: text.slice(0, 500) });
  }
  return out.slice(0, 30);
}

export type ClarifyStep = "close" | "ask_client" | "ask_price" | "wait";

/**
 * After the supplier answered: close (it priced), collect the details it asked
 * for, ask it for the price (it needs nothing more), or keep waiting (it only
 * said it got the email).
 */
export function afterSupplier(r: { priced: boolean; questions: number; acknowledged?: boolean }): ClarifyStep {
  if (r.priced) return "close";
  if (r.questions) return "ask_client";
  return r.acknowledged ? "wait" : "ask_price";
}

/**
 * The email back to the supplier with the client's answers: more questions
 * are still welcome before the last round; at the last one, it asks for the price.
 */
export const answersPurpose = (round: number): "answers" | "price" => (round >= MAX_ROUNDS ? "price" : "answers");

const fold = (t: string) =>
  foldForSearch(t)
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(va rugam|ne puteti|puteti|spune|spuneti|care este|care e|ce|cum|si|de|la|pentru|a|al|ale|un|o)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Questions asked twice (by one supplier or by two) once, in the order first asked. */
export function dedupeQuestions(questions: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const q of questions) {
    const text = q.replace(/\s+/g, " ").trim();
    const key = fold(text);
    if (!text || !key || seen.has(key)) continue;
    seen.add(key);
    out.push(text.slice(0, 500));
  }
  return out.slice(0, 30);
}

/** The day the client's answers are due (CLIENT_WAIT_DAYS working days after the email). */
export const clientAnswerDue = (sentDay: string): string => addWorkingDays(sentDay, CLIENT_WAIT_DAYS);

export type ClientQuestionsContext = {
  contactName: string | null;
  dealName: string;
  /** One group per product; a question several suppliers asked appears once. */
  groups: Array<{ equipment: string; questions: string[] }>;
  senderName: string;
};

/** The one email to the client per round. The suppliers are not named: they are the company's business. */
export function clientQuestionsMail(c: ClientQuestionsContext): { subject: string; body: string } {
  const groups = c.groups.map((g) => ({ ...g, questions: dedupeQuestions(g.questions) })).filter((g) => g.questions.length);
  let n = 0;
  const lines = [
    greeting(c.contactName),
    "",
    "Pentru a vă trimite o ofertă completă, avem nevoie de câteva detalii:",
    "",
    ...groups.flatMap((g) => [`${g.equipment}:`, ...g.questions.map((q) => `${++n}. ${q}`), ""]),
    "Ne puteți răspunde direct la acest email, pe puncte. Dacă unele detalii nu sunt încă stabilite, spuneți-ne și pornim de la ce știm.",
    "",
    "Mulțumim,",
    c.senderName,
  ];
  return { subject: `Detalii pentru oferta: ${c.dealName}`.slice(0, 150), body: lines.join("\n") };
}

export type AnsweredItem = Pick<RfqItem, "description" | "qty" | "unit" | "specs" | "kind"> & { id: string };
export type SupplierAnswersContext = {
  contactPerson: string | null;
  items: AnsweredItem[];
  qa: Array<{ question: string; answer: string | null; needItemId?: string | null }>;
  purpose: "answers" | "price";
  senderName: string;
};

/** The offer request: every product with its details, then the price (before the last round, more questions are still welcome). */
export function supplierAnswersMail(c: SupplierAnswersContext): { subject: string; body: string } {
  const ids = new Set(c.items.map((i) => i.id));
  const lines = (qa: SupplierAnswersContext["qa"], pad: string) =>
    qa.map((x) => (x.answer?.trim() ? `${pad}- ${x.question} ${x.answer.trim()}` : `${pad}- ${x.question} (nestabilit încă)`));
  const general = c.qa.filter((x) => !x.needItemId || !ids.has(x.needItemId));
  const first = c.items[0]?.description ?? "produse";
  const what = c.items.length > 1 ? `${first} și încă ${c.items.length - 1}` : first;
  const equipment = c.items.length > 0 && c.items.every((i) => i.kind === "equipment");
  const price = equipment
    ? "prețul total pentru fiecare echipament complet (cu sau fără TVA), termenul de livrare, transportul și valabilitatea ofertei"
    : "prețul pentru fiecare poziție (cu sau fără TVA), termenul de livrare, transportul și valabilitatea ofertei";
  const body = [
    greeting(c.contactPerson),
    "",
    c.qa.length ? "Revenim cu detaliile cerute. Vă rugăm să ne transmiteți o ofertă de preț pentru:" : "Vă rugăm să ne transmiteți o ofertă de preț pentru:",
    "",
    ...c.items.flatMap((it, i) => [`${i + 1}. ${itemText(it)}`, ...lines(c.qa.filter((x) => x.needItemId === it.id), "   ")]),
    ...(general.length ? ["", ...(c.items.length > 1 ? ["Pentru toate pozițiile:"] : []), ...lines(general, "")] : []),
    "",
    `Vă rugăm să precizați ${price}.`,
    ...(c.purpose === "answers" ? ["Dacă mai aveți nevoie de alte detalii, spuneți-ne și revenim cu ele."] : []),
    "",
    "Mulțumim,",
    c.senderName,
  ];
  return { subject: `Cerere de ofertă: ${what}`.slice(0, 150), body: body.join("\n") };
}
