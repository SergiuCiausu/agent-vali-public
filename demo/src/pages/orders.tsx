import { SectionHeader, StatusPill, type StatusTone } from "@agent-vali/ui";
import { confirmationDue, findDifferences, orderEmailTemplate, orderSubtotal, orderTab, ORDER_STATUS_RO } from "@core/order_rules";
import { isLate, lastExpected, margin, orderDelivered, partlyDelivered } from "@core/delivery_rules";
import { itemStep, ITEM_STEPS, ITEM_STEP_LABEL, type ItemStep } from "@core/item_progress";
import { addWorkingDays, holidayName, workingDaysBetween } from "@core/working_days";
import { useI18n } from "../i18n";
import { num } from "../format";
import { Panel } from "../components/ui";
import { CLIENT, DEAL_ITEMS, DEMO_TODAY, ORDERS, RATES, SELLER } from "../data/agent";
import { CoreNote } from "./quotes";

const STEP_EN: Record<ItemStep, string> = {
  identified: "identified", clarifying: "gathering details", requested: "asked a supplier", priced: "price in",
  offered: "offered to client", ordered: "ordered", received: "received",
};
const TAB_TONE: Record<string, StatusTone> = { to_place: "neutral", waiting: "warn", transit: "neutral", late: "danger", delivered: "ok" };
const TAB_EN: Record<string, string> = { to_place: "to place", waiting: "awaiting confirmation", transit: "in transit", late: "late", delivered: "delivered" };
const TAB_RO: Record<string, string> = { to_place: "de plasat", waiting: "așteaptă confirmarea", transit: "în drum", late: "întârziată", delivered: "livrată" };

export function OrdersPage() {
  const { t, lang } = useI18n();
  const steps = DEAL_ITEMS.map((i) => ({ ...i, step: itemStep(i.facts) }));
  const counts = ITEM_STEPS.map((s) => ({ s, n: steps.filter((x) => x.step === s).length }));
  const expected = lastExpected(ORDERS);
  const costRon = ORDERS.reduce((s, o) => s + (orderSubtotal(o.lines) + o.deliveryCost) * (RATES[o.currency] ?? 1), 0);
  const m = margin(41_800, Math.round(costRon * 100) / 100);
  const holidays = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => `2026-12-${22 + n}`).map((d) => ({ d, name: holidayName(d) })).filter((x) => x.name);
  const first = ORDERS[0]!;
  const email = orderEmailTemplate({
    supplierName: first.supplier, contactPerson: "Mihai Dobre", lines: first.lines.map((l) => ({ description: l.description, partCode: null, qty: l.qty, unit: l.unit, unitPrice: l.unitPrice })),
    currency: first.currency, deliveryCost: first.deliveryCost, quoteRef: "oferta dvs. din 15 decembrie", deliveryAddress: "Str. Exemplului 10, Brașov",
    billing: { name: SELLER.company, cui: null, regCom: null, address: null }, senderName: SELLER.name, senderPhone: null, reference: CLIENT.name,
  });

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={t({ en: "Orders & delivery", ro: "Comenzi și livrări" })}
        title={t({ en: `Where every piece is, for ${CLIENT.name}`, ro: `Unde e fiecare piesă, pentru ${CLIENT.name}` })}
        meta={t({
          en: `Today is ${DEMO_TODAY} in this demo. Deadlines count Romanian working days: weekends and public holidays don't count.`,
          ro: `În demo, azi e ${DEMO_TODAY}. Termenele numără zile lucrătoare din România: fără weekenduri și sărbători legale.`,
        })}
      />
      <CoreNote files="order_rules.ts · delivery_rules.ts · item_progress.ts · working_days.ts" />

      <Panel title={t({ en: "Pieces by step", ro: "Piese pe pași" })} meta={`${steps.length} ${t({ en: "pieces", ro: "piese" })}`}>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {counts.map(({ s, n }) => (
            <div key={s} className="rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] px-1 py-2">
              <div className="tabular text-lg font-semibold text-[var(--color-ink-900)]">{n}</div>
              <div className="text-[var(--color-ink-500)]">{lang === "en" ? STEP_EN[s] : ITEM_STEP_LABEL[s]}</div>
            </div>
          ))}
        </div>
        <ul className="mt-4 divide-y divide-[var(--color-ink-100)] text-sm">
          {steps.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 py-1.5">
              <span className="text-[var(--color-ink-700)]">{i.description}</span>
              <span className="flex items-center gap-2">
                <span className="hidden gap-0.5 sm:flex" aria-hidden>
                  {ITEM_STEPS.map((s, k) => (
                    <span key={s} className="h-1.5 w-5 rounded-full" style={{ background: k <= ITEM_STEPS.indexOf(i.step) ? "var(--color-brand-500)" : "var(--color-ink-200)" }} />
                  ))}
                </span>
                <span className="w-36 text-right text-xs text-[var(--color-ink-500)]">{lang === "en" ? STEP_EN[i.step] : ITEM_STEP_LABEL[i.step]}</span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <div className="grid gap-4 md:grid-cols-2">
        {ORDERS.map((o) => {
          const tab = orderTab(o, DEMO_TODAY);
          const late = isLate(o, DEMO_TODAY);
          const diffs = findDifferences(o.lines, o.lines.map((l) => ({ id: l.id, unitPrice: l.confirmedPrice, qty: l.confirmedQty })));
          const askConfirm = o.status === "placed" && o.placedDay && confirmationDue(o.placedDay, DEMO_TODAY);
          return (
            <Panel key={o.id} title={o.supplier} meta={tab ? <StatusPill tone={TAB_TONE[tab] ?? "neutral"}>{lang === "en" ? TAB_EN[tab]! : TAB_RO[tab]!}</StatusPill> : undefined}>
              <div className="text-xs text-[var(--color-ink-500)]">
                {t({ en: "Status in the app: ", ro: "Stare în aplicație: " })}{ORDER_STATUS_RO[o.status]} · {t({ en: "placed", ro: "plasată" })} {o.placedDay ?? "–"} · {t({ en: "promised", ro: "promisă" })} {o.promisedDate ?? "–"}
              </div>
              <ul className="mt-2 space-y-1 text-sm">
                {o.lines.map((l) => (
                  <li key={l.id} className="flex justify-between gap-2">
                    <span className="text-[var(--color-ink-700)]">{l.description}</span>
                    <span className="tabular shrink-0 font-mono text-xs">{num(l.deliveredQty, lang)}/{num(l.qty, lang)} {l.unit}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex flex-wrap gap-1">
                {late && o.promisedDate && <StatusPill tone="danger">{t({ en: `${workingDaysBetween(o.promisedDate, DEMO_TODAY)} working days late`, ro: `întârziată ${workingDaysBetween(o.promisedDate, DEMO_TODAY)} zile lucrătoare` })}</StatusPill>}
                {partlyDelivered(o.lines) && <StatusPill tone="warn">{t({ en: "partly delivered", ro: "livrată parțial" })}</StatusPill>}
                {orderDelivered(o.lines) && <StatusPill tone="ok">{t({ en: "all in", ro: "totul a sosit" })}</StatusPill>}
                {askConfirm && <StatusPill tone="warn">{t({ en: "no confirmation after 2 working days: ask for it", ro: "fără confirmare după 2 zile lucrătoare: cere-o" })}</StatusPill>}
                {diffs.map((d) => <StatusPill key={d.id} tone="danger">{t({ en: `confirmed ${d.confirmedPrice} instead of ${d.orderedPrice} ${o.currency}`, ro: `confirmat ${d.confirmedPrice} în loc de ${d.orderedPrice} ${o.currency}` })}</StatusPill>)}
              </div>
            </Panel>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t({ en: "The deal as a whole", ro: "Oportunitatea în ansamblu" })}>
          <dl className="grid grid-cols-2 gap-y-1.5 text-sm">
            <dt className="text-[var(--color-ink-500)]">{t({ en: "Last piece expected", ro: "Ultima piesă așteptată" })}</dt>
            <dd className="text-right font-mono">{expected.day ?? "–"}{expected.unknown ? t({ en: " (one order has no date)", ro: " (o comandă fără dată)" }) : ""}</dd>
            <dt className="text-[var(--color-ink-500)]">{t({ en: "Margin over orders' cost", ro: "Marjă peste costul comenzilor" })}</dt>
            <dd className="text-right font-mono">{m ? `${m.pct}%` : "–"}</dd>
            <dt className="text-[var(--color-ink-500)]">{t({ en: "Client reply due (2 working days)", ro: "Răspuns client (2 zile lucrătoare)" })}</dt>
            <dd className="text-right font-mono">{addWorkingDays(DEMO_TODAY, 2)}</dd>
          </dl>
          <p className="mt-3 text-xs text-[var(--color-ink-500)]">
            {t({ en: "Skipped as holidays this week: ", ro: "Sărbători sărite săptămâna asta: " })}
            {holidays.map((h) => `${h.d} (${h.name})`).join(", ")}
          </p>
        </Panel>
        <Panel title={t({ en: "Order email", ro: "Emailul de comandă" })} meta="orderEmailTemplate()">
          <div className="text-sm font-medium text-[var(--color-ink-900)]">{email.subject}</div>
          <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] p-3 font-sans text-xs text-[var(--color-ink-700)]">{email.body}</pre>
        </Panel>
      </div>
    </div>
  );
}
