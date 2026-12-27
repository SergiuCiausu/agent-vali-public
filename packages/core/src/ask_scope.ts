/**
 * What a card's button is about: the opportunity, and the pieces or the request
 * (docs/card-scope-plan.md). The sentence the user sees names them in words; this
 * goes with it so the assistant and its tools don't have to find them by name.
 * Saved on the user's message as one text block, next to the opportunity's state.
 */
export type AskScope = { dealId: string; needItemIds?: string[]; rfqId?: string };

export const SCOPE_START = '<despre oportunitate="';

/** Names come from the CRM and emails: nothing in them can close the block. */
const clean = (s: string) => s.replace(/[<>"]/g, "").replace(/\s+/g, " ").trim().slice(0, 200);

export function scopeText(scope: AskScope, names: { deal: string; pieces: string[]; supplier: string | null }): string {
  const what = [
    `oportunitatea ${clean(names.deal)}`,
    ...(names.pieces.length ? [`${names.pieces.length === 1 ? "piesa" : "piesele"} ${names.pieces.map(clean).join("; ")}`] : []),
    ...(names.supplier ? [`cererea către ${clean(names.supplier)}`] : []),
  ].join(", ");
  return [
    `${SCOPE_START}${scope.dealId}" piese="${(scope.needItemIds ?? []).join(" ")}" cerere="${scope.rfqId ?? ""}">`,
    `Mesajul vine de pe butonul unui card și e doar despre: ${what}. Folosește id-urile de mai sus și nu arăta altceva, chiar dacă în chat e aleasă altă oportunitate.`,
    "</despre>",
  ].join("\n");
}

export function readScope(text: string): AskScope | null {
  const m = /^<despre oportunitate="([^"]+)" piese="([^"]*)" cerere="([^"]*)">/.exec(text);
  if (!m) return null;
  const pieces = m[2]!.split(" ").filter(Boolean);
  return { dealId: m[1]!, ...(pieces.length ? { needItemIds: pieces } : {}), ...(m[3] ? { rfqId: m[3] } : {}) };
}
