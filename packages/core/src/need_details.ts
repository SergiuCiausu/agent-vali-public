/**
 * The details a supplier needs to price a piece, asked of the client before
 * any request is drafted (docs/details-before-requests-plan.md). Pure: shared
 * by Convex (needQuestions.ts) and the assistant.
 */

export const QUESTION_MAX = 300;
export const ANSWER_MAX = 2000;
/** Per deal; a split asks at most this many. */
export const QUESTIONS_MAX = 30;

/** One line of text, trimmed; null when empty. */
export function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== "string") return null;
  const t = raw.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

/** Two questions are the same when their words are: case, punctuation and spacing aside. */
export function questionKey(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/** A piece's specs with the client's answers after them, as the request text shows them. */
export function specsWithDetails(specs: string | null, details: readonly string[] | undefined): string | null {
  const parts = [specs?.trim(), ...(details ?? []).map((d) => d.trim())].filter((x): x is string => !!x);
  return parts.length ? parts.join("; ") : null;
}

/** "Lipsesc 2 detalii de la client pentru Pompă, Vană: …" — why a draft wasn't made. */
export function missingText(rows: ReadonlyArray<{ text: string; item: string | null }>): string {
  const n = rows.length;
  const items = [...new Set(rows.map((r) => r.item ?? "toată cererea"))];
  const head = n === 1 ? "Lipsește un detaliu de la client" : `Lipsesc ${n} detalii de la client`;
  const list = rows.slice(0, 5).map((r) => r.text).join(" · ");
  return `${head} pentru ${items.slice(0, 4).join(", ")}${items.length > 4 ? "…" : ""}: ${list}${n > 5 ? " …" : ""}. Nu fac nicio cerere către furnizori până nu sunt completate: răspunde-le, trimite întrebările clientului sau spune să ceri fără ele.`;
}
