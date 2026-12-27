import { useState } from "react";
import { Check, Copy, ExternalLink, Mail, MessageCircle, Phone, Send } from "lucide-react";
import { Button, buttonVariants, PopupDialog, StatusPill, type StatusTone } from "@agent-vali/ui";
import { confirmationDue, findDifferences, orderCallScript, orderEmailTemplate, orderMessageText, ORDER_STATUS_RO, siteList, type OrderChannel, type OrderStatus, type OrderTextInput } from "@core/order_rules";
import { isLate } from "@core/delivery_rules";
import { addWorkingDays, workingDaysBetween } from "@core/working_days";
import { useI18n, type Bi } from "../../i18n";
import { SELLER } from "../../data/agent";
import { DEMO_TODAY, logEvent, supplier, supplierName, updateDeal, updateOrder, type Deal, type Order } from "../../data/deals";
import { deliverySummary, orderRon, orderTotal } from "../../data/agent-calc";
import { area, DoneLine, field, label, useFmt, type Fmt } from "./kit";

export const ORDER_STATUS_EN: Record<OrderStatus, string> = {
  to_place: "To place",
  placed: "Waiting for confirmation",
  confirmed: "Confirmed",
  shipped: "Shipped",
  delivered: "Delivered",
  problem: "Problem",
  cancelled: "Cancelled",
};

const CHANNEL: Record<OrderChannel, Bi> = {
  email: { en: "Email", ro: "Email" },
  site: { en: "On the website", ro: "Pe site" },
  phone: { en: "Phone", ro: "Telefon" },
  message: { en: "Message (WhatsApp)", ro: "Mesaj (WhatsApp)" },
};

export function statusTone(o: Order): StatusTone {
  if (o.difference || isLate(o, DEMO_TODAY) || o.status === "problem") return "danger";
  if (o.status === "to_place" || o.status === "placed") return "warn";
  return "ok";
}

const textInput = (deal: Deal, o: Order): OrderTextInput => ({
  supplierName: supplierName(o.providerId),
  contactPerson: supplier(o.providerId)?.contact ?? null,
  lines: o.lines.map((l) => ({ description: l.description, partCode: l.partCode, qty: l.qty, unit: l.unit, unitPrice: l.unitPrice })),
  currency: o.currency,
  deliveryCost: o.deliveryCost,
  quoteRef: null,
  deliveryAddress: deal.address,
  billing: { name: SELLER.company, cui: null, regCom: null, address: null },
  senderName: SELLER.name,
  senderPhone: null,
  reference: deal.client,
});

/** Mirrors the real components/deals/orders-panel.tsx: one card per supplier order. */
export function OrdersPanel({ deal, always = false }: { deal: Deal; always?: boolean }) {
  const { t } = useI18n();
  const [done, setDone] = useState<string | null>(null);
  if (!deal.orders.length && !always) return null;
  return (
    <section className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-sm)]" aria-labelledby="orders-h">
      <h2 id="orders-h" className="text-sm font-semibold text-[var(--color-ink-900)]">
        {t({ en: "Supplier orders", ro: "Comenzi la furnizori" })}
      </h2>
      <EstimatedDay deal={deal} />
      {deal.orders.some((o) => o.status !== "to_place") && <DeliverySummary deal={deal} />}
      {!deal.orders.length && (
        <p className="mt-2 text-sm text-[var(--color-ink-700)]">
          {t({ en: "The orders are prepared when the client accepts the offer (stage Order confirmed).", ro: "Comenzile se pregătesc când clientul acceptă oferta (etapa Comandă confirmată)." })}
        </p>
      )}
      <ul className="mt-3 flex flex-col gap-4">
        {deal.orders.map((o) => (
          <OrderCard key={o.id} deal={deal} o={o} onDone={setDone} />
        ))}
      </ul>
      <DoneLine text={done} />
    </section>
  );
}

/** The deal's delivery day ("Termen livrare"), red once passed. */
function EstimatedDay({ deal }: { deal: Deal }) {
  const f = useFmt();
  if (!deal.estimatedDelivery) return null;
  const late = deal.estimatedDelivery < DEMO_TODAY && deal.stage !== "Livrat" && deal.stage !== "Plătit integral";
  return (
    <p className="mt-1 text-sm text-[var(--color-ink-700)]">
      {f.t({ en: "Delivery due", ro: "Termen livrare" })}:{" "}
      <span className={late ? "font-medium text-[var(--color-danger)]" : "font-medium text-[var(--color-ink-900)]"}>{f.day(deal.estimatedDelivery)}</span>
      {late && <span className="text-[var(--color-danger)]"> · {f.t({ en: "passed", ro: "a trecut" })}</span>}
    </p>
  );
}

/** Cost in lei, the last piece expected, the margin over the accepted offer (delivery_rules.ts). */
function DeliverySummary({ deal }: { deal: Deal }) {
  const f = useFmt();
  const { t } = f;
  const s = deliverySummary(deal);
  return (
    <dl className="mt-3 grid gap-3 rounded-[var(--radius-md)] bg-[var(--color-ink-50)] p-3 text-sm sm:grid-cols-3">
      <div>
        <dt className="text-xs text-[var(--color-ink-500)]">{t({ en: "Cost of the orders", ro: "Cost comenzi" })}</dt>
        <dd className="font-medium text-[var(--color-ink-900)]">{f.cur(s.costRon)}</dd>
        {s.foreign && <dd className="text-xs text-[var(--color-ink-500)]">{t({ en: "at the exchange rate of ", ro: "la cursul BNR din " })}{f.day(DEMO_TODAY)}</dd>}
      </div>
      <div>
        <dt className="text-xs text-[var(--color-ink-500)]">{t({ en: "Last piece", ro: "Ultima piesă" })}</dt>
        <dd className={s.late.length ? "font-medium text-[var(--color-danger)]" : "font-medium text-[var(--color-ink-900)]"}>
          {s.last.day ? f.day(s.last.day) : "–"}
          {s.last.unknown && <span className="font-normal text-[var(--color-ink-500)]">{t({ en: " (an order has no date)", ro: " (o comandă fără dată)" })}</span>}
        </dd>
        <dd className="text-xs text-[var(--color-ink-500)]">
          {t({ en: `${s.delivered}/${s.orders} orders delivered`, ro: `${s.delivered}/${s.orders} comenzi livrate` })}
          {s.late.length ? t({ en: `, ${s.late.length} late`, ro: `, ${s.late.length} întârziate` }) : ""}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-[var(--color-ink-500)]">{t({ en: "Margin", ro: "Marjă" })}</dt>
        <dd className={s.margin && s.margin.amount < 0 ? "font-medium text-[var(--color-danger)]" : "font-medium text-[var(--color-ink-900)]"}>
          {s.margin ? `${f.cur(s.margin.amount)} (${f.num(s.margin.pct)}%)` : t({ en: "no offer sent from the app", ro: "fără ofertă trimisă din aplicație" })}
        </dd>
      </div>
    </dl>
  );
}

function OrderCard({ deal, o, onDone }: { deal: Deal; o: Order; onDone: (s: string) => void }) {
  const f = useFmt();
  const { t, lang } = f;
  const late = isLate(o, DEMO_TODAY);
  const provider = supplierName(o.providerId);
  const ron = o.currency !== "RON" ? orderRon(o) : null;
  const set = (patch: Partial<Order>, en: string, ro: string) => {
    updateOrder(deal.id, o.id, (x) => ({ ...x, ...patch }));
    updateDeal(deal.id, (d) => logEvent(d, `${provider}: ${en}`, `${provider}: ${ro}`));
    onDone(t({ en, ro }));
  };
  return (
    <li className="rounded-[var(--radius-md)] border border-[var(--color-ink-100)] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-[var(--color-ink-900)]">{provider}</span>
        <StatusPill tone={statusTone(o)}>{lang === "ro" ? ORDER_STATUS_RO[o.status] : ORDER_STATUS_EN[o.status]}</StatusPill>
        {o.orderNo && <span className="font-mono text-xs text-[var(--color-ink-700)]">{t({ en: "no.", ro: "nr." })} {o.orderNo}</span>}
        <span className="ml-auto text-sm font-medium text-[var(--color-ink-900)]">
          {f.cur(orderTotal(o), o.currency)}
          {ron !== null && <span className="font-normal text-[var(--color-ink-500)]"> (~{f.cur(ron)})</span>}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-ink-500)]">
        {o.status === "to_place" ? (
          <label className="flex items-center gap-1">
            {t({ en: "Channel:", ro: "Canal:" })}
            <select
              className="rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-1 py-0.5 text-xs text-[var(--color-ink-900)]"
              value={o.channel}
              onChange={(e) => updateOrder(deal.id, o.id, (x) => ({ ...x, channel: e.target.value as OrderChannel }))}
            >
              {(["email", "site", "phone", "message"] as const).map((c) => (
                <option key={c} value={c}>
                  {t(CHANNEL[c])}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span>
            {t({ en: "Channel: ", ro: "Canal: " })}
            {t(CHANNEL[o.channel])}
          </span>
        )}
        {o.placedDay && <span>{t({ en: "Placed: ", ro: "Plasată: " })}{f.day(o.placedDay)}</span>}
        {o.confirmedDay && <span>{t({ en: "Confirmed: ", ro: "Confirmată: " })}{f.day(o.confirmedDay)}</span>}
        {o.promisedDate && (
          <span className={late ? "font-medium text-[var(--color-danger)]" : "font-medium text-[var(--color-ink-700)]"}>
            {t({ en: "Promised delivery: ", ro: "Livrare promisă: " })}
            {f.day(o.promisedDate)}
            {late && t({ en: ` (${workingDaysBetween(o.promisedDate, DEMO_TODAY)} working days late)`, ro: ` (întârziată ${workingDaysBetween(o.promisedDate, DEMO_TODAY)} zile lucrătoare)` })}
          </span>
        )}
        {o.shippedDay && <span>{t({ en: "Shipped: ", ro: "Expediată: " })}{f.day(o.shippedDay)}</span>}
        {o.shipFrom && <span>{t({ en: "From: ", ro: "Din: " })}{o.shipFrom}</span>}
        {o.carrier && (
          <span>
            {o.carrier}
            {o.trackingNo && <span className="font-mono"> · AWB {o.trackingNo}</span>}
          </span>
        )}
        {o.deliveredDay && <span>{t({ en: "Delivered: ", ro: "Livrată: " })}{f.day(o.deliveredDay)}</span>}
      </div>

      <ul className="mt-2 divide-y divide-[var(--color-ink-100)] text-sm">
        {o.lines.map((l) => (
          <li key={l.id} className="flex flex-wrap justify-between gap-x-3 py-1">
            <span className="text-[var(--color-ink-900)]">
              {l.description}
              {l.partCode && <span className="font-mono text-xs text-[var(--color-ink-500)]"> {l.partCode}</span>}
            </span>
            <span className="text-[var(--color-ink-700)]">
              {f.num(l.qty)} {l.unit} × {f.cur(l.unitPrice, o.currency)} = {f.cur(l.qty * l.unitPrice, o.currency)}
              {l.confirmedPrice !== null && o.status !== "to_place" && !o.difference && <span className="text-[var(--color-ink-500)]"> · {t({ en: "confirmed", ro: "confirmat" })}</span>}
              {l.deliveredQty > 0 && (
                <span className="text-[var(--color-ok)]">
                  {" "}· {t({ en: "delivered", ro: "livrat" })} {f.num(l.deliveredQty)}/{f.num(l.qty)}
                </span>
              )}
            </span>
          </li>
        ))}
        {o.deliveryCost > 0 && (
          <li className="flex justify-between py-1 text-[var(--color-ink-700)]">
            <span>Transport</span>
            <span>{f.cur(o.deliveryCost, o.currency)}</span>
          </li>
        )}
      </ul>

      {o.difference && <Difference deal={deal} o={o} f={f} onDone={onDone} />}

      {o.status === "to_place" && o.channel === "email" && <EmailOrder key={o.id} deal={deal} o={o} onSent={() => set({ status: "placed", placedDay: DEMO_TODAY }, "order sent (demo: nothing left)", "comandă trimisă (demo: nu pleacă nimic)")} />}
      {o.status === "to_place" && o.channel === "site" && <SiteOrder deal={deal} o={o} />}
      {o.status === "to_place" && (o.channel === "phone" || o.channel === "message") && <ManualOrder deal={deal} o={o} />}
      {o.status === "to_place" && o.channel !== "email" && (
        <Button className="mt-3" size="sm" variant="secondary" onClick={() => set({ status: "placed", placedDay: DEMO_TODAY }, "order placed (typed in)", "comanda e înregistrată (introdus manual)")}>
          {t({ en: "I placed the order", ro: "Am plasat comanda" })}
        </Button>
      )}
      {o.status === "placed" && !o.difference && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--color-ink-500)]">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              set(
                { status: "confirmed", confirmedDay: DEMO_TODAY, promisedDate: o.promisedDate ?? addWorkingDays(DEMO_TODAY, 5), lines: o.lines.map((l) => ({ ...l, confirmedPrice: l.unitPrice, confirmedQty: l.qty })) },
                "confirmation recorded",
                "confirmarea e înregistrată",
              )
            }
          >
            {t({ en: "Confirmed by the supplier", ro: "Confirmat de furnizor" })}
          </Button>
          {o.placedDay && confirmationDue(o.placedDay, DEMO_TODAY)
            ? <span className="text-[var(--color-warn)]">{t({ en: "No confirmation after 2 working days: ask for it.", ro: "Fără confirmare după 2 zile lucrătoare: cere-o." })}</span>
            : t({ en: "Waiting for the confirmation (by email it's read on its own).", ro: "Așteaptă confirmarea (pe email se citește singură)." })}
        </div>
      )}
      {(o.status === "placed" || o.status === "confirmed" || o.status === "shipped") && !o.difference && (
        <div className="mt-3 flex flex-wrap gap-2">
          {o.status !== "shipped" && (
            <Button size="sm" variant="secondary" onClick={() => set({ status: "shipped", shippedDay: DEMO_TODAY }, "order shipped (typed in)", "comanda e expediată (introdus manual)")}>
              {t({ en: "Shipped", ro: "Expediat" })}
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => set({ status: "delivered", deliveredDay: DEMO_TODAY, lines: o.lines.map((l) => ({ ...l, deliveredQty: l.qty })) }, "order delivered", "comanda e livrată")}>
            {t({ en: "Delivered", ro: "Livrat" })}
          </Button>
        </div>
      )}
    </li>
  );
}

/** The supplier confirmed other prices (order_rules.ts findDifferences): accept or dispute. */
function Difference({ deal, o, f, onDone }: { deal: Deal; o: Order; f: Fmt; onDone: (s: string) => void }) {
  const { t } = f;
  const diffs = findDifferences(o.lines, o.lines.map((l) => ({ id: l.id, unitPrice: l.confirmedPrice, qty: l.confirmedQty })));
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState("");
  return (
    <div role="alert" className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-danger)] bg-[var(--color-danger-tint)] p-3 text-sm">
      <p className="font-medium text-[var(--color-danger)]">
        {o.difference === "disputed" ? t({ en: "Difference disputed", ro: "Diferență contestată" }) : t({ en: "Price difference", ro: "Diferență de preț" })}
        {t({ en: ": the order doesn't count as confirmed until you settle it.", ro: ": comanda nu contează ca confirmată până nu o rezolvi." })}
      </p>
      <ul className="mt-1 text-[var(--color-ink-900)]">
        {diffs.map((d) => (
          <li key={d.id}>
            {d.description}:{" "}
            {t({
              en: `confirmed ${d.confirmedPrice !== null ? f.cur(d.confirmedPrice, o.currency) : "–"} instead of ${f.cur(d.orderedPrice, o.currency)}`,
              ro: `confirmat ${d.confirmedPrice !== null ? f.cur(d.confirmedPrice, o.currency) : "–"} în loc de ${f.cur(d.orderedPrice, o.currency)}`,
            })}
          </li>
        ))}
      </ul>
      {o.difference === "disputed" && <p className="text-xs text-[var(--color-ink-700)]">{t({ en: "Waiting for a corrected confirmation from the supplier.", ro: "Aștept o confirmare corectată de la furnizor." })}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={() => {
            updateOrder(deal.id, o.id, (x) => ({
              ...x,
              difference: null,
              status: "confirmed",
              confirmedDay: DEMO_TODAY,
              promisedDate: x.promisedDate ?? addWorkingDays(DEMO_TODAY, 10),
              lines: x.lines.map((l) => ({ ...l, unitPrice: l.confirmedPrice ?? l.unitPrice })),
            }));
            onDone(t({ en: "The difference is accepted; the order is confirmed.", ro: "Diferența e acceptată; comanda e confirmată." }));
          }}
        >
          {t({ en: "Accept the difference", ro: "Accept diferența" })}
        </Button>
        {!disputing && o.difference !== "disputed" && (
          <Button size="sm" variant="secondary" onClick={() => setDisputing(true)}>
            {t({ en: "Dispute", ro: "Contest" })}
          </Button>
        )}
      </div>
      {disputing && (
        <div className="mt-2 flex flex-wrap gap-2">
          <input className={`${field} min-w-0 flex-1`} placeholder={t({ en: "what you told the supplier", ro: "ce i-ai spus furnizorului" })} value={note} onChange={(e) => setNote(e.target.value)} />
          <Button
            size="sm"
            variant="secondary"
            disabled={!note.trim()}
            onClick={() => {
              updateOrder(deal.id, o.id, (x) => ({ ...x, difference: "disputed" }));
              setDisputing(false);
            }}
          >
            {t({ en: "Save", ro: "Salvează" })}
          </Button>
        </div>
      )}
    </div>
  );
}

function CopyButton({ text, what }: { text: string; what: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      {copied ? t({ en: "Copied", ro: "Copiat" }) : what}
    </Button>
  );
}

function EmailOrder({ deal, o, onSent }: { deal: Deal; o: Order; onSent: () => void }) {
  const { t } = useI18n();
  const start = orderEmailTemplate(textInput(deal, o));
  const [to, setTo] = useState(supplier(o.providerId)?.email ?? "");
  const [subject, setSubject] = useState(start.subject);
  const [body, setBody] = useState(start.body);
  const [asking, setAsking] = useState(false);
  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-[var(--color-ink-100)] pt-3">
      <p className="flex items-center gap-1 text-xs text-[var(--color-ink-500)]">
        <Mail className="size-3.5" aria-hidden />
        {t({ en: "The order email (from order_rules.ts, in Romanian). It leaves only when you press “Send the order”.", ro: "Emailul comenzii. Pleacă doar când apeși „Trimite comanda”." })}
      </p>
      <label className="flex flex-col gap-1">
        <span className={label}>{t({ en: "To", ro: "Către" })}</span>
        <input className={field} value={to} onChange={(e) => setTo(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>{t({ en: "Subject", ro: "Subiect" })}</span>
        <input className={field} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>{t({ en: "Text", ro: "Text" })}</span>
        <textarea className={area} rows={12} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!to || !subject.trim() || !body.trim()} onClick={() => setAsking(true)}>
          <Send className="size-4" aria-hidden /> {t({ en: "Send the order", ro: "Trimite comanda" })}
        </Button>
      </div>
      {asking && (
        <PopupDialog
          title={t({ en: `Send the order to ${to}?`, ro: `Trimit comanda către ${to}?` })}
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button size="sm" variant="ghost" onClick={() => setAsking(false)}>
                {t({ en: "No", ro: "Nu" })}
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setAsking(false);
                  onSent();
                }}
              >
                <Send className="size-4" aria-hidden />
                {t({ en: "Yes, send", ro: "Da, trimite" })}
              </Button>
            </>
          }
        >
          <p>
            {t({ en: "Supplier: ", ro: "Furnizor: " })}
            {supplierName(o.providerId)}. {t({ en: "In the demo nothing leaves.", ro: "În demo nu pleacă nimic." })}
          </p>
        </PopupDialog>
      )}
    </div>
  );
}

function SiteOrder({ deal, o }: { deal: Deal; o: Order }) {
  const { t } = useI18n();
  const list = siteList(textInput(deal, o));
  const site = supplier(o.providerId)?.website;
  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-[var(--color-ink-100)] pt-3 text-sm">
      <p className="text-[var(--color-ink-700)]">{t({ en: "You place the order on the website (the app doesn't pay or type card details). The list to copy:", ro: "Plasezi tu comanda pe site (aplicația nu plătește și nu introduce date de card). Lista de copiat:" })}</p>
      <pre className="rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] p-2 font-[inherit] whitespace-pre-wrap text-[var(--color-ink-900)]">{list}</pre>
      <div className="flex flex-wrap gap-2">
        {site && (
          <a href={site} target="_blank" rel="noopener noreferrer" className={buttonVariants({ size: "sm" })}>
            <ExternalLink className="size-4" aria-hidden /> {t({ en: "Open the website", ro: "Deschide site-ul" })}
          </a>
        )}
        <CopyButton text={list} what={t({ en: "Copy the list", ro: "Copiază lista" })} />
      </div>
    </div>
  );
}

function ManualOrder({ deal, o }: { deal: Deal; o: Order }) {
  const { t } = useI18n();
  const input = textInput(deal, o);
  const text = o.channel === "phone" ? orderCallScript(input) : orderMessageText(input);
  const phone = supplier(o.providerId)?.phone;
  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-[var(--color-ink-100)] pt-3 text-sm">
      <p className="flex items-center gap-1 text-xs text-[var(--color-ink-500)]">
        {o.channel === "phone" ? <Phone className="size-3.5" aria-hidden /> : <MessageCircle className="size-3.5" aria-hidden />}
        {o.channel === "phone" ? `${t({ en: "The call script", ro: "Scriptul apelului" })}${phone ? ` · ${phone}` : ""}` : t({ en: "The message to send", ro: "Mesajul de trimis" })}
      </p>
      <pre className="rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] p-2 font-[inherit] whitespace-pre-wrap text-[var(--color-ink-900)]">{text}</pre>
      <div className="flex flex-wrap gap-2">
        {o.channel === "phone" && phone && (
          <a href={`tel:${phone.replace(/\s/g, "")}`} className={buttonVariants({ size: "sm", variant: "secondary" })}>
            <Phone className="size-4" aria-hidden /> {phone}
          </a>
        )}
        <CopyButton text={text} what={t({ en: "Copy the text", ro: "Copiază textul" })} />
      </div>
    </div>
  );
}
