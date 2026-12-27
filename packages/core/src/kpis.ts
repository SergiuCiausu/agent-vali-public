/**
 * The voice page's KPI strip (docs/voice-kpis-plan.md §1): counts in, tile
 * texts out. Runs on the server (convex/kpis.ts), like all formatting.
 */

const LOCALE = "ro-RO";

export type KpiCounts = {
  todos: { today: number; overdue: number };
  open: { count: number; sums: Array<{ currency: string; amount: number; deals: number }> };
  offers: { sent: number; replies: number };
  orders: { late: number; toPlace: number };
  future: { due: number; total: number };
  /** A read hit its limit: the number is "at least". */
  capped: { todos: boolean; open: boolean; orders: boolean; future: boolean };
};

export type KpiKey = "todos" | "open" | "offers" | "orders" | "future";

export type KpiTile = {
  key: KpiKey;
  value: string;
  label: string;
  note: string | null;
  /** Something waits on the user: the note shows in the accent colour. */
  alert: boolean;
  /** What a tap asks the assistant. */
  prompt: string;
  /** The button's accessible name. */
  aria: string;
};

/** Romanian count + noun: 1 sarcină, 3 sarcini, 20 de sarcini, 101 sarcini. */
export function countRo(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`;
  const de = n >= 20 && (n % 100 === 0 || n % 100 >= 20);
  return `${n} ${de ? "de " : ""}${many}`;
}

const moneyShort = new Map<string, Intl.NumberFormat>();
/** Whole units, for a tile: "184.500 RON". */
export function formatMoneyShort(amount: number, currency: string): string {
  let f = moneyShort.get(currency);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, { style: "currency", currency, currencyDisplay: "code", maximumFractionDigits: 0, minimumFractionDigits: 0 });
    moneyShort.set(currency, f);
  }
  return f.format(Math.round(amount));
}

/**
 * Open deals' money by currency, without FX: the currency with the most deals
 * leads (RON on a tie), the others are listed after it.
 */
export function splitByCurrency(rows: ReadonlyArray<{ amount: number | null; currency: string | null }>): KpiCounts["open"]["sums"] {
  const by = new Map<string, { currency: string; amount: number; deals: number }>();
  for (const r of rows) {
    if (r.amount === null) continue;
    const currency = r.currency || "RON";
    const s = by.get(currency) ?? { currency, amount: 0, deals: 0 };
    s.amount += r.amount;
    s.deals++;
    by.set(currency, s);
  }
  return [...by.values()].sort((a, b) => b.deals - a.deals || (a.currency === "RON" ? -1 : b.currency === "RON" ? 1 : b.amount - a.amount));
}

const atLeast = (s: string, capped: boolean) => (capped ? `${s}+` : s);

export function kpiTiles(c: KpiCounts): KpiTile[] {
  const [main, ...others] = c.open.sums;
  const tiles: Array<Omit<KpiTile, "aria">> = [
    {
      key: "todos",
      value: atLeast(String(c.todos.today), c.capped.todos),
      label: "Sarcini azi",
      note: c.todos.overdue > 0 ? `+${countRo(c.todos.overdue, "restantă", "restante")}` : null,
      alert: c.todos.overdue > 0,
      prompt: "Ce am de făcut azi?",
    },
    {
      key: "open",
      value: atLeast(main ? formatMoneyShort(main.amount, main.currency) : "0", c.capped.open),
      label: "În lucru",
      note: others.length ? others.map((o) => `+ ${formatMoneyShort(o.amount, o.currency)}`).join(" ") : c.open.count ? countRo(c.open.count, "oportunitate", "oportunități") : null,
      alert: false,
      prompt: "Ce oportunități am în lucru?",
    },
    {
      key: "offers",
      value: atLeast(String(c.offers.sent), c.capped.open),
      label: "Oferte trimise",
      note: c.offers.replies > 0 ? `${c.offers.replies} cu răspuns nou` : null,
      alert: c.offers.replies > 0,
      prompt: "Ce oferte am trimise?",
    },
    {
      key: "orders",
      value: atLeast(String(c.orders.late), c.capped.orders),
      label: "Comenzi întârziate",
      note: c.orders.toPlace > 0 ? `${c.orders.toPlace} de plasat` : null,
      alert: c.orders.late > 0,
      prompt: "Ce comenzi la furnizori sunt întârziate?",
    },
    {
      key: "future",
      value: atLeast(String(c.future.due), c.capped.future),
      label: "De reluat",
      note: c.future.total > c.future.due ? `din ${c.future.total} în Viitoare` : null,
      alert: c.future.due > 0,
      prompt: "Ce oportunități am de reluat?",
    },
  ];
  return tiles.map((t) => ({ ...t, aria: `${t.label}: ${t.value}${t.note ? `, ${t.note}` : ""}. Întreabă asistentul.` }));
}
