/**
 * Made-up data for the "Azi" page: what waits on each opportunity, the to-dos, the next
 * 7 days, leads handed over from prospecting and today's prospecting work.
 * Every company, person and figure is invented.
 */
import type { Bi } from "../i18n";
import { DEMO_TODAY } from "./agent";
import { LEADS, type Lead } from "./pipeline";

export { DEMO_TODAY };

/** An ISO day plus n days. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const same = (s: string): Bi => ({ en: s, ro: s });

// ── Opportunities: one row per opportunity, in the place it waits ─────────

export type WorkRow = {
  dealId: string;
  client: string;
  name: Bi;
  lines: Bi[];
  waitingDays: number;
  /** An open to-do of this opportunity from an earlier day. */
  lateDay?: string;
  /** A new need not read yet. */
  unread?: boolean;
};

export type WorkBucket = "new" | "send" | "check" | "wait";

export const WORK: Record<WorkBucket, WorkRow[]> = {
  new: [
    {
      dealId: "d-101",
      client: "Fabrica de Pâine Delta SRL",
      name: { en: "Tunnel oven, spare parts", ro: "Cuptor tunel, piese de schimb" },
      lines: [{ en: "Split the client's need into parts", ro: "Împarte nevoia clientului în piese" }],
      waitingDays: 0,
      unread: true,
    },
    {
      dealId: "d-102",
      client: "Agroferm Câmpia SRL",
      name: { en: "Irrigation pumps, 2027 season", ro: "Pompe irigații sezon 2027" },
      lines: [
        { en: "3 details to ask the client before requests", ro: "3 detalii de cerut clientului înainte de cereri" },
        { en: "Pick suppliers for 4 items", ro: "Alege furnizori pentru 4 poziții" },
      ],
      waitingDays: 2,
    },
  ],
  send: [
    {
      dealId: "d-103",
      client: "Lactate Someș SA",
      name: { en: "Stainless gaskets and valves", ro: "Garnituri și valve inox" },
      lines: [{ en: "Prepare the orders to suppliers", ro: "Pregătește comenzile către furnizori" }],
      waitingDays: 5,
    },
    {
      dealId: "d-104",
      client: "Metalurgica Alfa SRL",
      name: { en: "Bearings and drive belts", ro: "Rulmenți și curele transmisie" },
      lines: [
        { en: "2 quote requests to send", ro: "2 cereri de ofertă de trimis" },
        { en: "Look up prices on the website of 1 supplier", ro: "Caută prețurile pe site la 1 furnizor" },
      ],
      waitingDays: 3,
      lateDay: addDays(DEMO_TODAY, -3),
    },
    {
      dealId: "d-105",
      client: "Brutăria Valea Verde SRL",
      name: { en: "Pumps and hoses, washing line", ro: "Pompe și furtunuri linie spălare" },
      lines: [{ en: "Check the offer and send it", ro: "Verifică oferta și trimite-o" }],
      waitingDays: 1,
    },
  ],
  check: [
    {
      dealId: "d-106",
      client: "Mobila Carpatina SRL",
      name: { en: "Pneumatic tools", ro: "Scule pneumatice" },
      lines: [
        { en: "The client replied: confirm what they said", ro: "Clientul a răspuns: confirmă ce a spus" },
        { en: "1 order confirmed at a different price or quantity", ro: "o comandă confirmată cu alt preț sau altă cantitate" },
      ],
      waitingDays: 4,
    },
    {
      dealId: "d-107",
      client: "Termoplast Vest SRL",
      name: { en: "Conveyor gear motors", ro: "Motoreductoare bandă" },
      lines: [{ en: "3 prices to check", ro: "3 prețuri de verificat" }],
      waitingDays: 2,
    },
  ],
  wait: [
    {
      dealId: "d-108",
      client: "Hotel Panoramic SRL",
      name: { en: "Heating circulation pumps", ro: "Pompe circulație centrală" },
      lines: [{ en: "1 late order", ro: "o comandă întârziată" }],
      waitingDays: 12,
    },
    {
      dealId: "d-109",
      client: "Ferma Dealul Mare SRL",
      name: { en: "Feed dosing system", ro: "Sistem dozare furaje" },
      lines: [{ en: "1 order without confirmation", ro: "o comandă fără confirmare" }],
      waitingDays: 9,
    },
    {
      dealId: "d-110",
      client: "Construct Nord SRL",
      name: { en: "500 l compressor", ro: "Compresor 500 l" },
      lines: [{ en: "2 suppliers are late with their answer", ro: "2 furnizori întârzie cu răspunsul" }],
      waitingDays: 6,
    },
  ],
};

/** Opportunities past the ones Azi reads. */
export const WORK_MORE = 3;

// ── To-dos ────────────────────────────────────────────────────────────────

export type Todo = {
  id: string;
  title: Bi;
  day: string;
  dueTime?: string;
  client?: string;
  dealName?: Bi;
  /** auto: made by the app from an opportunity; manual: typed by the user. */
  source: "auto" | "manual";
  actionLabel?: Bi;
  status: "open" | "done";
};

export const TODOS: Todo[] = [
  {
    id: "t1",
    title: { en: "Call Agroferm about the pump details", ro: "Sună la Agroferm pentru detaliile pompelor" },
    day: addDays(DEMO_TODAY, -2),
    client: "Agroferm Câmpia SRL",
    dealName: { en: "Irrigation pumps, 2027 season", ro: "Pompe irigații sezon 2027" },
    source: "manual",
    status: "open",
  },
  {
    id: "t2",
    title: { en: "Send the offer to the client", ro: "Trimite oferta către client" },
    day: addDays(DEMO_TODAY, -1),
    client: "Tipografia Litera SRL",
    dealName: { en: "Offset paper and inks", ro: "Hârtie și cerneluri offset" },
    source: "auto",
    actionLabel: { en: "Open the offer", ro: "Deschide oferta" },
    status: "open",
  },
  {
    id: "t3",
    title: { en: "Call with Termoplast about the gear motors", ro: "Apel cu Termoplast despre motoreductoare" },
    day: DEMO_TODAY,
    dueTime: "09:30",
    client: "Termoplast Vest SRL",
    dealName: { en: "Conveyor gear motors", ro: "Motoreductoare bandă" },
    source: "manual",
    status: "open",
  },
  {
    id: "t4",
    title: { en: "Check the delivery from the supplier", ro: "Verifică livrarea de la furnizor" },
    day: DEMO_TODAY,
    client: "Hidro Service Banat SRL",
    dealName: { en: "Filters and membranes", ro: "Filtre și membrane" },
    source: "auto",
    actionLabel: { en: "Open deliveries", ro: "Deschide livrările" },
    status: "open",
  },
  {
    id: "t5",
    title: { en: "Ask the supplier to confirm the order", ro: "Cere confirmarea comenzii de la furnizor" },
    day: DEMO_TODAY,
    client: "Vinuri Târnave SRL",
    dealName: { en: "Wine transfer pumps", ro: "Pompe transfer vin" },
    source: "auto",
    actionLabel: { en: "Open the order", ro: "Deschide comanda" },
    status: "open",
  },
  {
    id: "t6",
    title: { en: "Prepare the presentation for Mobila Carpatina", ro: "Pregătește prezentarea pentru Mobila Carpatina" },
    day: DEMO_TODAY,
    dueTime: "14:00",
    source: "manual",
    status: "open",
  },
  {
    id: "t7",
    title: { en: "Reply to the logistics email", ro: "Răspunde la emailul de logistică" },
    day: DEMO_TODAY,
    source: "manual",
    status: "done",
  },
];

/** To-dos on the next days that the list above doesn't hold (the strip only shows counts). */
export const LATER_COUNTS: Record<string, number> = {
  [addDays(DEMO_TODAY, 1)]: 3,
  [addDays(DEMO_TODAY, 2)]: 2,
  [addDays(DEMO_TODAY, 6)]: 4,
};

/** Legal holidays inside the strip. */
export const HOLIDAYS: Record<string, Bi> = {
  "2026-12-25": { en: "Christmas Day", ro: "Crăciunul" },
  "2026-12-26": { en: "Second day of Christmas", ro: "A doua zi de Crăciun" },
};

// ── Leads handed over from prospecting ────────────────────────────────────

const good = LEADS.filter((l) => !l.score.rejected);
const pick = (i: number): Lead => good[i % Math.max(1, good.length)] ?? LEADS[0]!;

export type Handoff = { id: string; lead: Lead; needs: number; needsText: Bi; from: string; at: Bi; updated?: boolean };

export const HANDOFFS: Handoff[] = [
  {
    id: "h1",
    lead: pick(0),
    needs: 2,
    needsText: { en: "energy audit, new pumps for the cooling line", ro: "audit energetic, pompe noi pentru linia de răcire" },
    from: "Andrei Stan",
    at: { en: "today, 08:40", ro: "azi, 08:40" },
  },
  {
    id: "h2",
    lead: pick(3),
    needs: 1,
    needsText: { en: "compressed air leaks in the workshop", ro: "pierderi de aer comprimat în atelier" },
    from: "Andrei Stan",
    at: { en: "yesterday, 16:15", ro: "ieri, 16:15" },
    updated: true,
  },
];

// ── Prospecting: back from a snooze, late leads ───────────────────────────

export type Back = { lead: Lead; note: Bi | null };

export const BACK: Back[] = [
  { lead: pick(5), note: { en: "Asked us to come back after the holidays, budget approved in January.", ro: "Au cerut să revenim după sărbători, buget aprobat în ianuarie." } },
  { lead: pick(8), note: null },
];

export type StartKind = "run" | "open" | "blocked";

export type Overdue = {
  lead: Lead;
  step: string;
  stepLabel: Bi;
  daysOver: number;
  next: Bi;
  start: StartKind;
  /** Why the step can't run yet (blocked). */
  reason?: Bi;
  /** Uses paid registry credits. */
  credits?: boolean;
};

const STEPS: Record<string, { label: Bi; next: Bi; start: StartKind; credits?: boolean; reason?: Bi }> = {
  contacts: { label: { en: "Find contacts", ro: "Găsire contacte" }, next: { en: "Look for contacts", ro: "Caută contacte" }, start: "run", credits: true },
  enrich: { label: { en: "Company research", ro: "Cercetare firmă" }, next: { en: "Research the company", ro: "Cercetează firma" }, start: "run" },
  draft: { label: { en: "First message", ro: "Primul mesaj" }, next: { en: "Write the first message", ro: "Scrie primul mesaj" }, start: "run" },
  review: { label: { en: "Message review", ro: "Verificare mesaj" }, next: { en: "Check the message", ro: "Verifică mesajul" }, start: "open" },
  followup: {
    label: { en: "Follow-up", ro: "Follow-up" },
    next: { en: "Send the follow-up", ro: "Trimite follow-up-ul" },
    start: "blocked",
    reason: { en: "Waits 3 working days after the first message.", ro: "Așteaptă 3 zile lucrătoare după primul mesaj." },
  },
};

const overdueRow = (i: number, step: keyof typeof STEPS, daysOver: number): Overdue => {
  const s = STEPS[step]!;
  return { lead: pick(i), step, stepLabel: s.label, daysOver, next: s.next, start: s.start, ...(s.reason ? { reason: s.reason } : {}), ...(s.credits ? { credits: true } : {}) };
};

export const OVERDUE: Overdue[] = [
  overdueRow(1, "contacts", 9),
  overdueRow(2, "draft", 7),
  overdueRow(4, "review", 6),
  overdueRow(6, "contacts", 5),
  overdueRow(7, "enrich", 4),
  overdueRow(9, "followup", 4),
  overdueRow(10, "draft", 3),
  overdueRow(11, "enrich", 2),
  overdueRow(12, "review", 2),
  overdueRow(13, "contacts", 1),
];

export const STEP_OPTIONS = Object.entries(STEPS).map(([value, s]) => ({ value, label: s.label }));

// ── Outreach today ────────────────────────────────────────────────────────

export const OUTREACH = { draftsToReview: 4, followUpsDue: 3 };

export type ReplyLabel = "interested" | "meeting_request" | "not_now" | "wrong_person" | "opt_out" | "other";

export const REPLY_LABEL: Record<ReplyLabel, Bi> = {
  interested: { en: "Interested", ro: "Interesat" },
  meeting_request: { en: "Wants a meeting", ro: "Vrea o întâlnire" },
  not_now: { en: "Not now", ro: "Nu acum" },
  wrong_person: { en: "Not the right person", ro: "Nu e persoana potrivită" },
  opt_out: { en: "Wants no more messages", ro: "Nu mai vrea mesaje" },
  other: { en: "Something else", ro: "Altceva" },
};

export type Reply = { id: string; lead: Lead; from: string; at: Bi; subject: Bi; excerpt: Bi; proposed: ReplyLabel; confidence: number };

export const REPLIES: Reply[] = [
  {
    id: "r1",
    lead: pick(2),
    from: "director.tehnic@example.com",
    at: { en: "22 Dec 2026, 08:12", ro: "22 dec. 2026, 08:12" },
    subject: { en: "Re: Energy use on the production line", ro: "Re: Consumul de energie pe linia de producție" },
    excerpt: {
      en: "Hello, the topic interests us. Could we talk on Monday or Tuesday after 10?",
      ro: "Bună ziua, subiectul ne interesează. Putem vorbi luni sau marți după ora 10?",
    },
    proposed: "meeting_request",
    confidence: 0.92,
  },
  {
    id: "r2",
    lead: pick(7),
    from: "office@example.com",
    at: { en: "21 Dec 2026, 17:40", ro: "21 dec. 2026, 17:40" },
    subject: { en: "Re: Compressors and compressed air", ro: "Re: Compresoare și aer comprimat" },
    excerpt: {
      en: "Thank you, we have just renewed the equipment. Write to us again in autumn.",
      ro: "Mulțumim, tocmai am înnoit echipamentele. Reveniți în toamnă.",
    },
    proposed: "not_now",
    confidence: 0.81,
  },
];

export type Manual = { id: string; lead: Lead; contact: string; channel: "linkedin" | "whatsapp"; draft: Bi };

export const MANUAL: Manual[] = [
  {
    id: "m1",
    lead: pick(1),
    contact: "Mihai Dobre",
    channel: "linkedin",
    draft: {
      en: "Hello Mihai, I saw that your plant is expanding the packing line. We help manufacturers cut energy and maintenance costs on pumps and compressors. Would a short call in January be useful?",
      ro: "Bună ziua, domnule Dobre, am văzut că fabrica extinde linia de ambalare. Ajutăm producătorii să scadă costurile cu energia și mentenanța la pompe și compresoare. V-ar fi utilă o discuție scurtă în ianuarie?",
    },
  },
  {
    id: "m2",
    lead: pick(4),
    contact: "Elena Marin",
    channel: "whatsapp",
    draft: {
      en: "Hello Ms Marin, as promised on the phone, here is the short summary of the audit. When would suit you for a visit?",
      ro: "Bună ziua, doamna Marin, cum am vorbit la telefon, vă trimit pe scurt ce cuprinde auditul. Când v-ar conveni o vizită?",
    },
  },
];

export type Meeting = { id: string; lead: Lead; type: "audit" | "call"; at: Bi };

export const MEETINGS: Meeting[] = [
  { id: "mt1", lead: pick(3), type: "audit", at: { en: "19 Dec 2026, 10:00", ro: "19 dec. 2026, 10:00" } },
  { id: "mt2", lead: pick(6), type: "call", at: { en: "21 Dec 2026, 15:30", ro: "21 dec. 2026, 15:30" } },
];

export const MEETING_TYPE: Record<Meeting["type"], Bi> = {
  audit: same("Audit"),
  call: { en: "Call", ro: "Apel" },
};
