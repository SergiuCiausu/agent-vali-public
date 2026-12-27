/**
 * The demo assistant's scripted answers and the made-up data its cards show.
 * Every client, supplier, person and address here is invented.
 */
import type { Bi } from "../i18n";

/** "Today" in the demo assistant: Tuesday 22 Dec 2026. */
export const ASSIST_TODAY = "2026-12-22";

// ---------- cards' data ----------

export type Tone = "ok" | "warn" | "danger" | "neutral";

export type TodoRow = {
  id: string;
  title: Bi;
  dueDate: string;
  dueTime?: string;
  overdueDays: number;
  client?: string;
  done?: boolean;
};

export type WorkRow = { id: string; client: string; name: Bi; waiting: Bi; lines: Bi[]; lateTodo?: Bi };

export const TODOS: TodoRow[] = [
  { id: "td1", title: { en: "Call back Fabrica de Test about the valve sizes", ro: "Sună înapoi la Fabrica de Test pentru dimensiunile robineților" }, dueDate: "2026-12-18", overdueDays: 2, client: "Fabrica de Test SA" },
  { id: "td2", title: { en: "Check the pump quote from Pompe Exemplu", ro: "Verifică oferta de pompe de la Pompe Exemplu" }, dueDate: "2026-12-21", overdueDays: 1, client: "Brutăria Demo SRL" },
  { id: "td3", title: { en: "Send the offer for the conveyor belts", ro: "Trimite oferta pentru benzile transportoare" }, dueDate: "2026-12-22", dueTime: "11:00", overdueDays: 0, client: "Exemplu Agro SRL" },
  { id: "td4", title: { en: "Confirm the delivery date with the courier", ro: "Confirmă data livrării cu curierul" }, dueDate: "2026-12-22", dueTime: "14:30", overdueDays: 0, client: "Mobila Model SRL" },
  { id: "td5", title: { en: "Follow up on the bearings offer", ro: "Revino la oferta de rulmenți" }, dueDate: "2026-12-22", overdueDays: 0, client: "Lactate Fictive SRL" },
  { id: "td6", title: { en: "Ask for the hose datasheet", ro: "Cere fișa tehnică a furtunului" }, dueDate: "2026-12-23", overdueDays: 0, client: "Brutăria Demo SRL" },
  { id: "td7", title: { en: "Prepare the order for the gearbox", ro: "Pregătește comanda pentru reductor" }, dueDate: "2026-12-23", dueTime: "10:00", overdueDays: 0, client: "Fabrica de Test SA" },
  { id: "td8", title: { en: "Check the invoice for the filters", ro: "Verifică factura pentru filtre" }, dueDate: "2026-12-24", overdueDays: 0, client: "Exemplu Agro SRL" },
  { id: "td9", title: { en: "Weekly call with the warehouse", ro: "Apelul săptămânal cu depozitul" }, dueDate: "2026-12-28", dueTime: "09:00", overdueDays: 0 },
  { id: "td10", title: { en: "Renew the motor offer", ro: "Reînnoiește oferta pentru motoare" }, dueDate: "2026-12-28", overdueDays: 0, client: "Mobila Model SRL" },
];

export const WORK: { new: WorkRow[]; send: WorkRow[]; check: WorkRow[]; wait: WorkRow[] } = {
  new: [
    { id: "w1", client: "Lactate Fictive SRL", name: { en: "Stainless pump for line 3", ro: "Pompă inox linia 3" }, waiting: { en: "2 h", ro: "2 h" }, lines: [{ en: "No pieces identified yet", ro: "Nicio piesă identificată încă" }] },
  ],
  send: [
    { id: "w2", client: "Exemplu Agro SRL", name: { en: "Conveyor belts", ro: "Benzi transportoare" }, waiting: { en: "1 day", ro: "1 zi" }, lines: [{ en: "Offer ready", ro: "Oferta e gata" }, { en: "3 pieces", ro: "3 piese" }] },
    { id: "w3", client: "Fabrica de Test SA", name: { en: "Valves DN50", ro: "Robineți DN50" }, waiting: { en: "3 days", ro: "3 zile" }, lines: [{ en: "2 requests to suppliers ready", ro: "2 cereri către furnizori gata" }], lateTodo: { en: "Overdue: call back about the sizes", ro: "Restant: sună înapoi pentru dimensiuni" } },
  ],
  check: [
    { id: "w4", client: "Brutăria Demo SRL", name: { en: "Pump line 2", ro: "Pompe linia 2" }, waiting: { en: "5 h", ro: "5 h" }, lines: [{ en: "New quote from Pompe Exemplu GmbH", ro: "Ofertă nouă de la Pompe Exemplu GmbH" }] },
  ],
  wait: [
    { id: "w5", client: "Mobila Model SRL", name: { en: "Motors 4 kW", ro: "Motoare 4 kW" }, waiting: { en: "4 days", ro: "4 zile" }, lines: [{ en: "Waiting for the client's answer", ro: "Se așteaptă răspunsul clientului" }] },
    { id: "w6", client: "Lactate Fictive SRL", name: { en: "6204 bearings", ro: "Rulmenți 6204" }, waiting: { en: "6 days", ro: "6 zile" }, lines: [{ en: "2 of 3 suppliers answered", ro: "Au răspuns 2 din 3 furnizori" }] },
  ],
};

export type DealRow = {
  id: string;
  client: string;
  name: Bi;
  stage: Bi;
  position: number;
  status: { label: Bi; tone: Tone };
  amount: string;
  items: Bi;
};

/** Ten made-up stages; the cards show the stage and its place. */
export const STAGE_TOTAL = 10;

export const SENT_DEALS: DealRow[] = [
  { id: "d1", client: "Brutăria Demo SRL", name: { en: "Pump line 2", ro: "Pompe linia 2" }, stage: { en: "Offer sent", ro: "Ofertă trimisă" }, position: 5, status: { label: { en: "Waiting for client", ro: "Așteaptă clientul" }, tone: "neutral" }, amount: "18.420 RON", items: { en: "4 pieces", ro: "4 piese" } },
  { id: "d2", client: "Mobila Model SRL", name: { en: "Motors 4 kW", ro: "Motoare 4 kW" }, stage: { en: "Offer sent", ro: "Ofertă trimisă" }, position: 5, status: { label: { en: "Follow up today", ro: "Revino azi" }, tone: "warn" }, amount: "9.860 RON", items: { en: "2 pieces", ro: "2 piese" } },
  { id: "d3", client: "Exemplu Agro SRL", name: { en: "Filters and seals", ro: "Filtre și garnituri" }, stage: { en: "Negotiation", ro: "Negociere" }, position: 6, status: { label: { en: "Client asked for a discount", ro: "Clientul a cerut reducere" }, tone: "warn" }, amount: "4.215 RON", items: { en: "7 pieces", ro: "7 piese" } },
  { id: "d4", client: "Lactate Fictive SRL", name: { en: "Gearbox", ro: "Reductor" }, stage: { en: "Offer sent", ro: "Ofertă trimisă" }, position: 5, status: { label: { en: "Opened by client", ro: "Deschisă de client" }, tone: "ok" }, amount: "12.990 RON", items: { en: "1 piece", ro: "1 piesă" } },
];

export type CompareOption = { key: string; title: Bi; total: string; best?: boolean; lead: Bi; delivery?: string; suppliers: string[]; reasons: Bi[] };

export const COMPARE: { options: CompareOption[]; missing: Bi[]; offer: { number: string; net: string; status: Bi } } = {
  options: [
    {
      key: "o1",
      title: { en: "Cheapest", ro: "Cea mai ieftină" },
      total: "14.730 RON",
      best: true,
      lead: { en: "12 days", ro: "12 zile" },
      delivery: "350 RON",
      suppliers: ["Pompe Exemplu GmbH", "Rulmenți Test SRL"],
      reasons: [{ en: "lowest total", ro: "cel mai mic total" }, { en: "all pieces covered", ro: "toate piesele acoperite" }],
    },
    {
      key: "o2",
      title: { en: "Fastest", ro: "Cea mai rapidă" },
      total: "16.120 RON",
      lead: { en: "4 days", ro: "4 zile" },
      suppliers: ["Demo Hidraulica SRL"],
      reasons: [{ en: "one supplier", ro: "un singur furnizor" }, { en: "in stock", ro: "pe stoc" }],
    },
    {
      key: "o3",
      title: { en: "One supplier", ro: "Un singur furnizor" },
      total: "16.480 RON",
      lead: { en: "7 days", ro: "7 zile" },
      delivery: "0 RON",
      suppliers: ["Pompe Exemplu GmbH"],
      reasons: [{ en: "free transport", ro: "transport gratuit" }],
    },
  ],
  missing: [{ en: "Seal kit 40 mm", ro: "Set garnituri 40 mm" }],
  offer: { number: "OF-2026-118", net: "18.420 RON", status: { en: "draft", ro: "ciornă" } },
};

export type RequestRow = { supplier: string; piece: Bi; sent: string; status: { label: Bi; tone: Tone } };

export const REQUESTS: RequestRow[] = [
  { supplier: "Demo Hidraulica SRL", piece: { en: "PVC hose 1\"", ro: "Furtun PVC 1\"" }, sent: "15.12", status: { label: { en: "No answer", ro: "Fără răspuns" }, tone: "warn" } },
  { supplier: "Pompe Exemplu GmbH", piece: { en: "Centrifugal pump 3 kW", ro: "Pompă centrifugă 3 kW" }, sent: "16.12", status: { label: { en: "Price received", ro: "Preț primit" }, tone: "ok" } },
  { supplier: "Rulmenți Test SRL", piece: { en: "6204 bearings", ro: "Rulmenți 6204" }, sent: "18.12", status: { label: { en: "Asked for details", ro: "A cerut detalii" }, tone: "neutral" } },
];

// ---------- scripts ----------

/** Cards the demo can show in the chat. */
export type CardKey = "today" | "week" | "sent" | "compare" | "contactWeek" | "board" | "people" | "why" | "spend" | "queue" | "requests";

/** A tool call in a scripted answer. `lookup`: a read on the way, one line with the card behind a click. */
export type ToolStep = { name: string; running: Bi; show: "card" | "lookup" | "none"; card?: CardKey; looked?: Bi };

/** A change that waits for the user's confirmation. */
export type WriteStep = {
  name: string;
  running: Bi;
  summary: Bi;
  question: Bi;
  lines: Bi[];
  done: Bi;
  note?: Bi;
  after: Bi;
};

export type Script = {
  id: string;
  q: Bi;
  /** Lower-case word starts that pick this answer when typed. */
  words: string[];
  tools: ToolStep[];
  /** Card-only answers: the card is the answer, the text stays for screen readers. */
  cardOnly?: boolean;
  text: Bi;
  write?: WriteStep;
};

export const SCRIPTS: Script[] = [
  {
    id: "today",
    q: { en: "What do I have to do today?", ro: "Ce am de făcut azi?" },
    words: ["today", "azi", "to do", "de făcut", "de facut"],
    tools: [{ name: "getToday", running: { en: "Looking at today's tasks…", ro: "Mă uit la sarcinile de azi…" }, show: "card", card: "today" }],
    cardOnly: true,
    text: { en: "2 overdue tasks, 3 for today and 6 opportunities waiting on you.", ro: "2 sarcini restante, 3 pentru azi și 6 oportunități care așteaptă după tine." },
  },
  {
    id: "week",
    q: { en: "What do I have this week?", ro: "Ce am săptămâna asta?" },
    words: ["this week", "săptămâna asta", "saptamana asta", "calendar"],
    tools: [{ name: "listTodos", running: { en: "Looking in the calendar…", ro: "Mă uit în calendar…" }, show: "card", card: "week" }],
    cardOnly: true,
    text: { en: "This week's tasks, by day.", ro: "Sarcinile săptămânii, pe zile." },
  },
  {
    id: "sent",
    q: { en: "Which offers have I sent?", ro: "Ce oferte am trimise?" },
    words: ["offer", "sent", "ofert", "trimise"],
    tools: [{ name: "findDeals", running: { en: "Searching the opportunities…", ro: "Caut în oportunități…" }, show: "card", card: "sent" }],
    text: {
      en: "4 offers are with clients. Mobila Model should get a follow-up today; Exemplu Agro asked for a discount.",
      ro: "4 oferte sunt la clienți. La Mobila Model ar trebui să revii azi; Exemplu Agro a cerut o reducere.",
    },
  },
  {
    id: "compare",
    q: { en: "Compare the quotes for Pump line 2", ro: "Compară ofertele pentru Pompe linia 2" },
    words: ["compar", "quote", "prețuri", "preturi", "pomp", "pump"],
    tools: [
      { name: "getDealNeed", running: { en: "Opening the pieces and requests…", ro: "Deschid piesele și cererile…" }, show: "lookup", card: "requests", looked: { en: "the pieces and requests", ro: "piesele și cererile" } },
      { name: "compareQuotes", running: { en: "Comparing the quotes…", ro: "Compar ofertele…" }, show: "card", card: "compare" },
    ],
    text: {
      en: "The cheapest option covers every piece but one: the seal kit still has no confirmed price.",
      ro: "Varianta cea mai ieftină acoperă toate piesele în afară de una: setul de garnituri nu are încă preț confirmat.",
    },
  },
  {
    id: "remind",
    q: { en: "Remind the supplier about the hose request", ro: "Amintește-i furnizorului de cererea pentru furtun" },
    words: ["remind", "amintește", "aminteste", "furtun", "hose", "reamint"],
    tools: [{ name: "getOfferProgress", running: { en: "Checking where each supplier is…", ro: "Mă uit unde e fiecare furnizor…" }, show: "lookup", card: "requests", looked: { en: "where each supplier is", ro: "unde e fiecare furnizor" } }],
    text: { en: "Demo Hidraulica has not answered since 15.12. I wrote the reminder; it goes out only if you confirm.", ro: "Demo Hidraulica nu a răspuns din 15.12. Am scris reamintirea; pleacă doar dacă o confirmi." },
    write: {
      name: "remindSupplier",
      running: { en: "Making the change…", ro: "Fac modificarea…" },
      summary: { en: "Reminder to Demo Hidraulica SRL", ro: "Reamintire către Demo Hidraulica SRL" },
      question: { en: "Send the reminder to Demo Hidraulica SRL?", ro: "Trimit reamintirea către Demo Hidraulica SRL?" },
      lines: [
        { en: "To: offers@hidraulica-demo.example.com", ro: "Către: oferte@hidraulica-demo.example.com" },
        { en: "Subject: Following up on the request for PVC hose 1\"", ro: "Subiect: Revenire la cererea pentru furtun PVC 1\"" },
        {
          en: "Hello, I'm following up on our request of 15.12 for PVC hose 1\" (50 m). Could you send us the price and the delivery time? Thank you.",
          ro: "Bună ziua, revin la cererea noastră din 15.12 pentru furtun PVC 1\" (50 m). Ne puteți trimite prețul și termenul de livrare? Mulțumesc.",
        },
      ],
      done: { en: "reminder sent to Demo Hidraulica SRL", ro: "reamintire trimisă către Demo Hidraulica SRL" },
      note: { en: "a task to check again on 29.12", ro: "o sarcină de verificat din nou pe 29.12" },
      after: { en: "Sent. I'll tell you when they answer.", ro: "Trimis. Îți spun când răspund." },
    },
  },
  {
    id: "contactWeek",
    q: { en: "Who should I contact this week?", ro: "Pe cine contactez săptămâna asta?" },
    words: ["contact", "who should", "pe cine", "contactez", "call"],
    tools: [{ name: "searchLeads", running: { en: "Searching the leads…", ro: "Caut în lead-uri…" }, show: "card", card: "contactWeek" }],
    text: { en: "These have a person to talk to and the best scores. Calls first, then the emails.", ro: "Acestea au o persoană de contact și cele mai bune scoruri. Întâi telefoanele, apoi emailurile." },
  },
  {
    id: "board",
    q: { en: "Show the leads by stage", ro: "Arată lead-urile pe etape" },
    words: ["pipeline", "stage", "board", "etap"],
    tools: [{ name: "searchLeads", running: { en: "Searching the leads…", ro: "Caut în lead-uri…" }, show: "card", card: "board" }],
    text: { en: "Here is where every scored lead sits right now.", ro: "Iată unde se află acum fiecare lead punctat." },
  },
  {
    id: "people",
    q: { en: "Who did we find at the top lead?", ro: "Pe cine am găsit la primul lead?" },
    words: ["people", "found", "persoan", "găsit", "gasit"],
    tools: [{ name: "getLead", running: { en: "Opening the lead…", ro: "Deschid lead-ul…" }, show: "card", card: "people" }],
    text: { en: "Found through the registry, the company site, job ads and email patterns. Sure is how certain the match is.", ro: "Găsite prin registru, site-ul firmei, anunțuri și tipare de email. Sigur arată cât de sigură e potrivirea." },
  },
  {
    id: "why",
    q: { en: "Why is the top lead hot?", ro: "De ce e primul lead fierbinte?" },
    words: ["why", "score", "hot", "de ce", "scor", "fierbinte"],
    tools: [{ name: "getLead", running: { en: "Opening the lead…", ro: "Deschid lead-ul…" }, show: "card", card: "why" }],
    text: { en: "The biggest points come from these rules:", ro: "Cele mai multe puncte vin din aceste reguli:" },
  },
  {
    id: "spend",
    q: { en: "How much did we spend today?", ro: "Cât am cheltuit azi?" },
    words: ["spend", "spent", "cost", "budget", "cheltuit", "buget"],
    tools: [{ name: "getClaudeSpend", running: { en: "Looking at the Claude spend…", ro: "Mă uit la cheltuiala Claude…" }, show: "card", card: "spend" }],
    text: { en: "All three are under their daily caps. The registry cap stops paid lookups by itself.", ro: "Toate trei sunt sub plafonul zilnic. Plafonul registrului oprește singur căutările plătite." },
  },
  {
    id: "queue",
    q: { en: "What's waiting to be sent?", ro: "Ce așteaptă să fie trimis?" },
    words: ["queue", "waiting", "coad", "așteapt", "astept"],
    tools: [{ name: "searchLeads", running: { en: "Searching the leads…", ro: "Caut în lead-uri…" }, show: "card", card: "queue" }],
    text: { en: "Nothing goes out without a person approving it first.", ro: "Nimic nu pleacă fără să fie aprobat întâi de un om." },
  },
];

/** The empty chat's suggestions: the app's three, then a few that show more of the demo. */
export const SUGGESTED = ["today", "week", "sent", "compare", "remind", "contactWeek"];

/** Files are not read in the demo: the answer says so. */
export const FILE_SCRIPT: Script = {
  id: "file",
  q: { en: "", ro: "" },
  words: [],
  tools: [{ name: "readChatFile", running: { en: "Reading the file…", ro: "Citesc fișierul…" }, show: "none" }],
  text: {
    en: "In this demo files stay in your browser and are not read. In the app I read price lists, quotes and pictures, and offer to record what I find.",
    ro: "În demo fișierele rămân în browser și nu se citesc. În aplicație citesc liste de prețuri, oferte și poze, și propun să trec ce găsesc.",
  },
};

export const FALLBACK: Bi = {
  en: "This demo answers a fixed set of questions. Try one of the suggestions.",
  ro: "Demo-ul răspunde la un set fix de întrebări. Încearcă una dintre sugestii.",
};

export function pickScript(text: string): Script | null {
  const s = text.toLowerCase();
  // The script whose words cover most of the question wins.
  let best: Script | null = null;
  let bestScore = 0;
  for (const x of SCRIPTS) {
    const score = x.words.filter((w) => s.includes(w)).reduce((n, w) => n + w.length, 0);
    if (score > bestScore) {
      best = x;
      bestScore = score;
    }
  }
  return best;
}

/** Past conversations in the sidebar, each a finished run of a script. */
export const PAST_THREADS: Array<{ id: string; title: Bi; script: string; approved?: boolean }> = [
  { id: "p1", title: { en: "Offers sent", ro: "Oferte trimise" }, script: "sent" },
  { id: "p2", title: { en: "Reminder for the hose", ro: "Reamintire furtun" }, script: "remind", approved: false },
  { id: "p3", title: { en: "Quotes for Pump line 2", ro: "Oferte Pompe linia 2" }, script: "compare" },
  { id: "p4", title: { en: "Why the lead is hot", ro: "De ce e lead-ul fierbinte" }, script: "why" },
];
