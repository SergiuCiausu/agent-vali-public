/**
 * What came of each change the assistant asked for (docs/chat-step-checks-plan.md):
 * one answer for the conversation's checkmarks and for the cards, so they
 * can't disagree. Pure.
 */
import type { ToolPartState } from "./use-chat";
import { PROSPECT_STEPS } from "./prospect/meta";

/**
 * Every tool that changes something, named so that the name fits whatever came
 * of it. Shown only in conversations from before the popup's summary was saved.
 */
export const STEP_NAMES: Readonly<Record<string, string>> = {
  // to-dos, opportunities, leads
  createTodo: "Adăugarea sarcinii", updateTodo: "Schimbarea sarcinii", deleteTodo: "Ștergerea sarcinii",
  
  
  moveDealStage: "Mutarea etapei", runStageTransition: "Tranziția etapei", 
  saveClient: "Salvarea clientului", 
  // the need and the requests
  processNeed: "Procesarea nevoii", saveNeedItems: "Salvarea pieselor", setProductLink: "Linkul produsului",
  proposeRequests: "Propunerea cererilor", addSupplierToRequests: "Adăugarea furnizorului la cereri", prepareRequests: "Pregătirea cererilor", updateRequest: "Schimbarea cererii", removeRequest: "Scoaterea cererii",
  sendRequests: "Trimiterea cererilor de ofertă", recordRequestDone: "Notarea cererii făcute", remindSupplier: "Reamintirea către furnizor", addRequestEmail: "Emailul furnizorului",
  setItemScope: "Echipament întreg sau separat", answerNeedDetails: "Detaliile de la client", editNeedDetails: "Schimbarea detaliilor de cerut clientului", waiveNeedDetails: "Cererea fără detaliile lipsă",
  updateClarifyQuestions: "Schimbarea întrebărilor către client", sendClarifyQuestions: "Trimiterea întrebărilor către client", answerClarifyQuestion: "Răspunsul la o întrebare a furnizorului",
  prepareOfferRequest: "Pregătirea cererii cu detalii", updateClarifyAnswers: "Schimbarea detaliilor pentru furnizor", sendClarifyAnswers: "Trimiterea detaliilor către furnizor", skipClarification: "Continuarea fără detaliile lipsă",
  // suppliers
  createProvider: "Adăugarea furnizorului", updateProvider: "Schimbarea furnizorului", setProviderActive: "Activarea sau oprirea furnizorului", rateProvider: "Nota furnizorului", setSupplierVat: "CUI-ul furnizorului",
  findProvidersOnWeb: "Căutarea de furnizori pe web", findProvidersForAllItems: "Căutarea de furnizori pentru toate piesele", searchNewSuppliers: "Căutarea de furnizori noi", cancelProviderSearch: "Oprirea căutării",
  addFoundSupplier: "Adăugarea furnizorului găsit", searchSupplierSites: "Căutarea pe site-urile furnizorilor", searchSupplierSite: "Căutarea pe site-ul furnizorului", pickSiteProduct: "Alegerea produsului de pe site",
  settleSitePiece: "Încheierea căutării unei piese", readProviderCatalog: "Citirea catalogului", fixSupplierCategories: "Repararea categoriilor",
  createBatch: "Pregătirea listei de cereri", updateBatch: "Schimbarea listei de cereri", updateBatchEmail: "Schimbarea unui email din listă", sendBatch: "Trimiterea listei de cereri", removeBatch: "Ștergerea listei de cereri", saveEmailTemplate: "Salvarea șablonului",
  // prices and the offer
  recordQuote: "Înregistrarea prețului", reviewQuote: "Verificarea prețului", readPastedQuote: "Citirea prețurilor din text", readQuoteFile: "Citirea prețurilor din fișier", saveChatFileToOffer: "Fișierul pus la ofertă", markQuotesReceived: "Notarea prețurilor primite",
  buildOffer: "Pregătirea ofertei", writeOffer: "Scrierea ofertei", updateOffer: "Schimbarea ofertei", writeOfferText: "Scrierea textelor ofertei", formatOffer: "Schimbarea aspectului ofertei", saveOfferFormat: "Salvarea formatului de ofertă", restoreOffer: "Revenirea la o variantă a ofertei", newOfferVersion: "Versiunea nouă a ofertei", setOfferProduct: "Alegerea produsului din ofertă", discardOffer: "Renunțarea la ofertă",
  draftEmail: "Scrierea emailului ofertei", sendEmail: "Trimiterea ofertei", recordOfferSent: "Notarea ofertei trimise",
  // the client
  updateFollowUpDraft: "Schimbarea emailului către client", sendClientEmail: "Trimiterea emailului către client", recordClientDecision: "Notarea deciziei clientului", recordClientContact: "Notarea discuției cu clientul", setRecontactDate: "Data de reluare",
  // orders
  prepareOrders: "Pregătirea comenzilor", updateOrderDraft: "Schimbarea comenzii", sendOrder: "Trimiterea comenzii", openSupplierOrderSite: "Comanda pe site", recordOrderEvent: "Notarea comenzii", resolveOrderChange: "Rezolvarea diferenței la comandă",
  recordShipment: "Notarea livrării", recordClientDelivery: "Notarea livrării la client", recordOutsideStep: "Notarea pasului făcut în afara aplicației",
  // the app itself
  updateSettings: "Schimbarea setărilor", saveSignature: "Salvarea semnăturii", refreshExchangeRate: "Actualizarea cursului", markNotificationsRead: "Marcarea notificărilor ca citite",
  // lead-discovery
  acceptHandoff: "Acceptarea lead-ului din lead-discovery", declineHandoff: "Refuzul lead-ului din lead-discovery", linkDealToSdsLead: "Legătura cu lead-ul din lead-discovery", unlinkDealFromSdsLead: "Desfacerea legăturii cu lead-discovery",
  // prospecting (lead-discovery, docs/commander-plan.md step 6)
  ...PROSPECT_STEPS,
};

/** A confirmed change whose result never came back (a crash): it may have been done. The same text is in convex/ai.ts. */
export const INTERRUPTED = "Întrerupt: nu se știe dacă s-a făcut. Verifică înainte să încerci din nou.";

/** done: with a note when a part still waits. problem: it ran, but not (all) of it happened. */
export type StepMark = "done" | "problem" | "failed" | "declined" | "waiting" | "running";
export type ChatStep = { mark: StepMark; text: string; note: string | null };

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** What a write says about itself when it ran but didn't do it (a stage the CRM refused, an email that didn't leave). */
export function notDone(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const said = typeof d.error === "string" && d.error ? d.error : typeof d.message === "string" && d.message ? d.message : null;
  // Some of it went through and some didn't: say which.
  const errors = strings(d.errors);
  const failed = Array.isArray(d.results) ? d.results.flatMap((r: { status?: unknown; message?: unknown } | null) => (r && typeof r.message === "string" && r.status !== "done" ? [r.message] : [])) : [];
  if (errors.length || failed.length) return [typeof d.message === "string" ? d.message : "O parte nu a mers.", ...errors, ...failed].join(" ");
  // Emails say `sent`, not `ok`; requests count what left and what became a to-do.
  if (d.sent === false) return said ?? "Emailul nu a plecat.";
  if (d.sent === 0 && d.todos === 0) return "Nu s-a trimis nimic.";
  return d.ok === false || d.moved === false ? (said ?? "Nu s-a făcut.") : null;
}

/**
 * The step a tool call is, or null: a lookup, an error meant for the model, or
 * a change that never got to the user's confirmation.
 */
export function stepOf(p: ToolPartState): ChatStep | null {
  const name = Object.hasOwn(STEP_NAMES, p.name) ? STEP_NAMES[p.name]! : null;
  if (!name) return null;
  // A write with no popup (the stars) has no summary: it says what it did itself.
  const told = p.state === "done" && p.data && typeof p.data === "object" ? (p.data as { stepText?: unknown }).stepText : null;
  const text = p.summary || (typeof told === "string" && told ? told.slice(0, 200) : name);
  switch (p.state) {
    case "done": {
      const problem = notDone(p.data);
      return problem ? { mark: "problem", text, note: problem } : { mark: "done", text, note: null };
    }
    case "error":
      if (p.quiet || (!p.summary && p.error !== INTERRUPTED)) return null;
      return { mark: "failed", text, note: p.error ?? "Nu a mers." };
    case "declined":
      return { mark: "declined", text, note: null };
    case "confirm":
      return { mark: "waiting", text, note: null };
    case "chosen":
      return { mark: p.approve ? "running" : "declined", text, note: null };
    case "running":
      return p.summary ? { mark: "running", text, note: null } : null;
  }
}
