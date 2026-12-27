import { useState, type ReactNode } from "react";
import { ArrowRight, Check, Mail, Paperclip, ShieldAlert, X } from "lucide-react";
import { Button, StatusPill, type StatusTone } from "@agent-vali/ui";
import type { CmpQuote, CmpRow } from "@core/compare_quotes";
import { useI18n, type Bi } from "../../i18n";
import { logEvent, moveDeal, stageIndex, supplierName, updateDeal, DEMO_TODAY, type Deal, type DealItem, type EmailMessage, type Rfq, type RfqStatus } from "../../data/deals";
import { comparison, replyBy } from "../../data/agent-calc";
import { Box, field, useFmt, type Fmt } from "./kit";
import { CHANNEL_LABEL } from "./need-panel";

const REQUEST_STATUS: Partial<Record<RfqStatus, { text: Bi; tone: StatusTone }>> = {
  sent: { text: { en: "Waiting for a reply", ro: "Așteptăm răspuns" }, tone: "neutral" },
  answered: { text: { en: "Replied", ro: "A răspuns" }, tone: "ok" },
  declined: { text: { en: "Declined", ro: "A refuzat" }, tone: "neutral" },
  no_reply: { text: { en: "No reply", ro: "Fără răspuns" }, tone: "neutral" },
};

const SOURCE: Record<CmpQuote["source"], Bi> = {
  email_ai: { en: "from email", ro: "din email" },
  manual: { en: "typed in", ro: "introdus manual" },
  manual_ai: { en: "from a conversation", ro: "din conversație" },
  web: { en: "from the website", ro: "de pe site" },
};

const LABELS: Array<{ value: EmailMessage["label"]; text: Bi }> = [
  { value: "quote", text: { en: "Price quote", ro: "Ofertă de preț" } },
  { value: "confirmation", text: { en: "Order confirmation", ro: "Confirmare de comandă" } },
  { value: "shipping", text: { en: "Shipping notice", ro: "Aviz de expediere" } },
  { value: "invoice", text: { en: "Invoice", ro: "Factură" } },
  { value: "delay", text: { en: "Delay / problem", ro: "Întârziere / problemă" } },
  { value: "other", text: { en: "Something else", ro: "Altceva" } },
];

export function setQuoteStatus(deal: Deal, quoteId: string, status: "confirmed" | "rejected") {
  const q = deal.quotes.find((x) => x.id === quoteId);
  updateDeal(deal.id, (d) =>
    logEvent(
      { ...d, quotes: d.quotes.map((x) => (x.id === quoteId ? { ...x, status } : x)) },
      `${status === "confirmed" ? "Price confirmed" : "Price rejected"}: ${q ? supplierName(q.providerId) : ""}`,
      `${status === "confirmed" ? "Preț confirmat" : "Preț respins"}: ${q ? supplierName(q.providerId) : ""}`,
    ),
  );
}

/** Mirrors the real components/deals/quotes-panel.tsx: replies, prices per piece, the move to "Ofertă furnizor primită". */
export function QuotesPanel({ deal }: { deal: Deal }) {
  const { t } = useI18n();
  const at = stageIndex(deal.stage);
  if (deal.items.length === 0 || (deal.rfqs.length === 0 && deal.quotes.length === 0) || at < 0 || at > 4) return null;
  const c = comparison(deal);
  return (
    <div className="flex flex-col gap-4">
      {deal.stage === "Cere ofertă furnizor" && <Readiness deal={deal} c={c} />}
      <Box title={t({ en: "Prices per piece", ro: "Prețuri pe piese" })}>
        <ul className="flex flex-col divide-y divide-[var(--color-ink-100)]">
          {deal.items.map((i, idx) => (
            <ItemPrices key={i.id} deal={deal} idx={idx} item={i} quotes={deal.quotes.filter((q) => q.needItemId === i.id && q.status !== "rejected")} rows={c.pieces.find((p) => p.itemId === i.id)?.rows ?? []} />
          ))}
        </ul>
      </Box>
      {deal.rfqs.some((r) => r.status !== "draft") && (
        <Box title={t({ en: "Suppliers asked", ro: "Furnizori întrebați" })}>
          <ul className="flex flex-col divide-y divide-[var(--color-ink-100)]">
            {deal.rfqs.filter((r) => r.status !== "draft").map((r) => (
              <RequestRow key={r.id} r={r} />
            ))}
          </ul>
        </Box>
      )}
      {deal.messages.length > 0 && (
        <Box title={t({ en: "Replies by email", ro: "Răspunsuri pe email" })}>
          <ul className="flex flex-col divide-y divide-[var(--color-ink-100)]">
            {deal.messages.map((m) => (
              <MessageRow key={m.id} m={m} />
            ))}
          </ul>
        </Box>
      )}
    </div>
  );
}

function Readiness({ deal, c }: { deal: Deal; c: ReturnType<typeof comparison> }) {
  const f = useFmt();
  const { t } = f;
  const r = c.readiness;
  const missing = r.missing.map((id) => deal.items.find((i) => i.id === id)?.description ?? id);
  const waiting = r.waiting.map((id) => deal.rfqs.find((x) => x.id === id)).filter((x): x is Rfq => !!x);
  return (
    <section className={`rounded-[var(--radius-lg)] p-5 ${r.ready ? "bg-[var(--color-ok-tint)]" : "bg-[var(--color-surface)] shadow-[var(--shadow-sm)]"}`} aria-live="polite">
      {r.ready ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[var(--color-ink-900)]">
            {t({ en: "Every piece has a confirmed price. You can move on to ", ro: "Fiecare piesă are un preț confirmat. Poți trece la " })}
            <span className="font-medium">{t({ en: "Supplier quotes in", ro: "Ofertă furnizor primită" })}</span>.
          </p>
          <Button onClick={() => moveDeal(deal.id, "Ofertă furnizor primită")}>
            <ArrowRight className="size-4" aria-hidden />
            {t({ en: "Move to Supplier quotes in", ro: "Mută în Ofertă furnizor primită" })}
          </Button>
        </div>
      ) : (
        <div className="text-sm text-[var(--color-ink-700)]">
          <p className="font-medium text-[var(--color-ink-900)]">{t({ en: "What's still missing before Supplier quotes in", ro: "Ce mai lipsește până la Ofertă furnizor primită" })}</p>
          <ul className="mt-1 list-disc pl-5">
            {missing.length > 0 && <li>{t({ en: "No confirmed price: ", ro: "Fără preț confirmat: " })}{missing.join("; ")}</li>}
            {waiting.map((w) => (
              <li key={w.id}>
                {t({ en: `Waiting for ${w.provider} until ${w.sentDay ? f.dayShort(replyBy(w.sentDay)) : "–"}`, ro: `Așteptăm ${w.provider} până ${w.sentDay ? f.dayShort(replyBy(w.sentDay)) : "–"}` })}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function ItemPrices({ deal, idx, item, quotes, rows }: { deal: Deal; idx: number; item: DealItem; quotes: CmpQuote[]; rows: CmpRow[] }) {
  const f = useFmt();
  const { t } = f;
  const confirmed = quotes.some((q) => q.status === "confirmed");
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-[var(--color-ink-900)]">
            {idx + 1}. {item.description}
            {item.kind === "equipment" && <span className="ml-1.5 text-xs font-medium text-[var(--color-brand-700)]">{t({ en: "complete equipment, one price", ro: "echipament complet, un singur preț" })}</span>}
          </p>
          {item.qty !== null && (
            <p className="text-xs text-[var(--color-ink-500)]">
              {f.num(item.qty)} {item.unit ?? "buc"}
            </p>
          )}
          {item.kind === "equipment" && item.components.length > 0 && (
            <p className="text-xs text-[var(--color-ink-500)]">
              {t({ en: "Made of: ", ro: "Componență: " })}
              {item.components.join("; ")}
            </p>
          )}
        </div>
        {confirmed ? <StatusPill tone="ok">{t({ en: "Has a price", ro: "Are preț" })}</StatusPill> : <StatusPill tone="warn">{t({ en: "No price", ro: "Fără preț" })}</StatusPill>}
      </div>
      {rows.length > 0 && <ComparisonTable deal={deal} rows={rows} f={f} />}
      {quotes.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-[var(--color-brand-700)]">
            {t({ en: "Details, evidence and corrections", ro: "Detalii, dovezi și corecturi" })} ({quotes.length})
          </summary>
          <ul className="mt-2 flex flex-col gap-2">
            {quotes.map((q) => (
              <QuoteRow key={q.id} deal={deal} q={q} />
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

/** Every price of the piece on one footing: lei without VAT, per the piece's unit, for its quantity, plus the transport share. */
function ComparisonTable({ deal, rows, f }: { deal: Deal; rows: CmpRow[]; f: Fmt }) {
  const { t } = f;
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-xs">
        <caption className="sr-only">{t({ en: "Price comparison", ro: "Comparație prețuri" })}</caption>
        <thead className="text-[var(--color-ink-500)]">
          <tr className="border-b border-[var(--color-ink-100)]">
            <th scope="col" className="py-1.5 pr-2 font-medium">{t({ en: "Supplier", ro: "Furnizor" })}</th>
            <th scope="col" className="py-1.5 pr-2 font-medium">{t({ en: "Source", ro: "Sursă" })}</th>
            <th scope="col" className="py-1.5 pr-2 text-right font-medium">{t({ en: "Net / unit", ro: "Fără TVA / unitate" })}</th>
            <th scope="col" className="py-1.5 pr-2 text-right font-medium">{t({ en: "Total with transport", ro: "Total cu transport" })}</th>
            <th scope="col" className="py-1.5 pr-2 font-medium">{t({ en: "Lead time", ro: "Termen" })}</th>
            <th scope="col" className="py-1.5 font-medium">{t({ en: "State", ro: "Stare" })}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <ComparisonRow key={r.quoteId} deal={deal} r={r} q={deal.quotes.find((x) => x.id === r.quoteId)!} f={f} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ComparisonRow({ deal, r, q, f }: { deal: Deal; r: CmpRow; q: CmpQuote; f: Fmt }) {
  const { t } = f;
  const provider = supplierName(r.providerId);
  const muted = r.status === "proposed" || r.superseded;
  const original = `${f.cur(q.unitPrice, q.currency)} / ${q.unit ?? "buc"}${q.packQty ? ` (${f.num(q.packQty)})` : ""}${q.vatIncluded ? t({ en: " incl. VAT", ro: " cu TVA" }) : ""}`;
  const extra = [r.packs ? t({ en: `${r.packs} packs`, ro: `${r.packs} pachete` }) : null, r.deliveryShareRon > 0 ? `transport ${f.cur(r.deliveryShareRon)}` : null].filter(Boolean);
  return (
    <tr className={`border-b border-[var(--color-ink-100)] align-top last:border-0 ${r.best ? "bg-[var(--color-ok-tint)]" : ""} ${muted ? "text-[var(--color-ink-500)]" : "text-[var(--color-ink-900)]"}`}>
      <td className="py-2 pr-2">
        <span className={`font-medium ${r.superseded ? "line-through" : ""}`}>{provider}</span>
        {r.best && <span className="ml-1 font-medium text-[var(--color-ok)]">· {t({ en: "best", ro: "cel mai bun" })}</span>}
        {r.reasons.length > 0 && <p className="mt-0.5">{r.reasons.join(" · ")}</p>}
        {r.flags.length > 0 && <p className="mt-0.5 text-[var(--color-warn)]">{t({ en: "To check: ", ro: "De verificat: " })}{r.flags.join(", ")}</p>}
        {r.superseded && <p className="mt-0.5">{t({ en: "replaced by the supplier's reply", ro: "înlocuit de răspunsul furnizorului" })}</p>}
      </td>
      <td className="py-2 pr-2">
        {r.kind === "oferta" ? t({ en: "Quote", ro: "Ofertă" }) : t({ en: "List price", ro: "Preț listat" })}
        <span className="block text-[var(--color-ink-500)]">{t(SOURCE[q.source])}</span>
      </td>
      <td className="py-2 pr-2 text-right font-mono tabular-nums">
        {r.unitRonNet !== null ? f.cur(r.unitRonNet) : "—"}
        <span className="block font-sans text-[var(--color-ink-500)]">{original}</span>
      </td>
      <td className="py-2 pr-2 text-right font-mono tabular-nums">
        <span className={r.cheapest ? "font-semibold" : ""}>{r.totalRon !== null ? f.cur(r.totalRon) : "—"}</span>
        {extra.length > 0 && <span className="block font-sans text-[var(--color-ink-500)]">{extra.join(" · ")}</span>}
      </td>
      <td className="py-2 pr-2">
        <span className={r.fastest ? "font-semibold" : ""}>{r.leadTimeDays !== null ? f.days(r.leadTimeDays) : "—"}</span>
        {r.expired && <span className="block text-[var(--color-danger)]">{t({ en: "expired", ro: "expirată" })}</span>}
      </td>
      <td className="py-2">
        {r.status === "confirmed" ? (
          <StatusPill tone="ok">{t({ en: "Confirmed", ro: "Confirmat" })}</StatusPill>
        ) : r.superseded ? (
          <StatusPill>{t({ en: "Replaced", ro: "Înlocuit" })}</StatusPill>
        ) : (
          <div className="flex items-center gap-1">
            <StatusPill tone="warn">{t({ en: "To check", ro: "De verificat" })}</StatusPill>
            <Button size="sm" variant="ghost" onClick={() => setQuoteStatus(deal, r.quoteId, "confirmed")} aria-label={t({ en: `Confirm the price from ${provider}`, ro: `Confirmă prețul de la ${provider}` })}>
              <Check className="size-4" aria-hidden />
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setQuoteStatus(deal, r.quoteId, "rejected")} aria-label={t({ en: `Reject the price from ${provider}`, ro: `Respinge prețul de la ${provider}` })}>
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        )}
      </td>
    </tr>
  );
}

function QuoteRow({ deal, q }: { deal: Deal; q: CmpQuote }) {
  const f = useFmt();
  const { t } = f;
  const proposed = q.status === "proposed";
  const meta = [
    q.qty !== null ? t({ en: `quantity ${q.qty}`, ro: `cantitate ${q.qty}` }) : null,
    q.leadTimeDays !== null ? t({ en: `delivery in ${q.leadTimeDays} days`, ro: `livrare în ${q.leadTimeDays} zile` }) : null,
    q.deliveryCost ? `transport ${f.cur(q.deliveryCost, q.currency)}` : null,
    q.validUntil ? t({ en: `valid until ${f.day(q.validUntil)}`, ro: `valabil până ${f.day(q.validUntil)}` }) : null,
  ].filter(Boolean);
  return (
    <li className={`rounded-[var(--radius-md)] border px-3 py-2 ${proposed ? "border-[var(--color-brand-200)] bg-[var(--color-brand-50)]" : "border-[var(--color-ink-100)]"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm">
          <span className={`font-medium tabular-nums text-[var(--color-ink-900)] ${q.superseded ? "line-through" : ""}`}>
            {f.cur(q.unitPrice, q.currency)} / {q.unit ?? "buc"}
          </span>
          {q.vatIncluded !== null && <span className="text-[var(--color-ink-500)]"> {q.vatIncluded ? t({ en: "incl. VAT", ro: "cu TVA" }) : t({ en: "excl. VAT", ro: "fără TVA" })}</span>}
          <span className="text-[var(--color-ink-500)]">
            {" "}· {supplierName(q.providerId)} · {t(SOURCE[q.source])}
          </span>
          {q.superseded && <span className="text-[var(--color-ink-500)]"> · {t({ en: "replaced by the supplier's reply", ro: "înlocuit de răspunsul furnizorului" })}</span>}
        </div>
        {proposed && (
          <div className="flex gap-1">
            <Button size="sm" onClick={() => setQuoteStatus(deal, q.id, "confirmed")}>
              <Check className="size-4" aria-hidden />
              {t({ en: "Confirm", ro: "Confirmă" })}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setQuoteStatus(deal, q.id, "rejected")} aria-label={t({ en: "Reject the price", ro: "Respinge prețul" })}>
              <X className="size-4" aria-hidden />
            </Button>
          </div>
        )}
      </div>
      {meta.length > 0 && <p className="mt-1 text-xs text-[var(--color-ink-500)]">{meta.join(" · ")}</p>}
    </li>
  );
}

function RequestRow({ r }: { r: Rfq }) {
  const f = useFmt();
  const { t } = f;
  const status = REQUEST_STATUS[r.status];
  const deadline = r.sentDay ? replyBy(r.sentDay) : null;
  const overdue = r.status === "sent" && !!deadline && deadline <= DEMO_TODAY;
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-sm">
          <span className="font-medium text-[var(--color-ink-900)]">{r.provider}</span>
          <span className="text-[var(--color-ink-500)]">
            {" "}· {t(CHANNEL_LABEL[r.channel])}
            {r.sentDay && t({ en: ` · sent ${f.dayShort(r.sentDay)}`, ro: ` · trimisă ${f.dayShort(r.sentDay)}` })}
            {deadline && r.status === "sent" && t({ en: ` · reply by ${f.dayShort(deadline)}`, ro: ` · răspuns până ${f.dayShort(deadline)}` })}
          </span>
        </div>
        {overdue ? <StatusPill tone="warn">{t({ en: "Late", ro: "Întârzie" })}</StatusPill> : status && <StatusPill tone={status.tone}>{t(status.text)}</StatusPill>}
      </div>
    </li>
  );
}

function MessageRow({ m }: { m: EmailMessage }) {
  const f = useFmt();
  const { t } = f;
  const [value, setValue] = useState(m.label);
  const [confirmed, setConfirmed] = useState(m.confirmed);
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-sm">
          <p className="flex items-center gap-1.5 font-medium text-[var(--color-ink-900)]">
            <Mail className="size-4 shrink-0 text-[var(--color-ink-500)]" aria-hidden />
            <span className="truncate">{m.subject}</span>
          </p>
          <p className="text-xs text-[var(--color-ink-500)]">
            {m.from} · {supplierName(m.providerId)} · {f.at(m.at)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1 text-xs text-[var(--color-ink-500)]">
            <span className="sr-only">{t({ en: "What the email is", ro: "Ce e emailul" })}</span>
            <select className={`${field} h-8 text-xs`} value={value} onChange={(e) => { setValue(e.target.value as EmailMessage["label"]); setConfirmed(true); }}>
              {LABELS.map((l) => (
                <option key={l.value} value={l.value}>
                  {t(l.text)}
                  {value === l.value && !confirmed ? t({ en: " (proposed)", ro: " (propus)" }) : ""}
                </option>
              ))}
            </select>
          </label>
          {!confirmed && (
            <Button size="sm" variant="ghost" onClick={() => setConfirmed(true)}>
              <Check className="size-4" aria-hidden />
              {t({ en: "Right", ro: "Corect" })}
            </Button>
          )}
        </div>
      </div>
      {m.warnings.length > 0 && (
        <p className="mt-1 flex items-start gap-1.5 text-xs text-[var(--color-warn)]">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {t({ en: `The email holds suspicious text (${m.warnings.join("; ")}). Check the prices carefully.`, ro: `Emailul conține text suspect (${m.warnings.join("; ")}). Verifică prețurile cu atenție.` })}
        </p>
      )}
      {m.attachments.length > 0 && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-ink-500)]">
          {m.attachments.map((a) => (
            <span key={a} className="inline-flex items-center gap-1">
              <Paperclip className="size-3.5" aria-hidden />
              {a}
            </span>
          ))}
        </p>
      )}
      <Details label={t({ en: "The email's text", ro: "Textul emailului" })}>{m.text}</Details>
    </li>
  );
}

export function Details({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-xs text-[var(--color-brand-700)]">{label}</summary>
      <p className="mt-1 whitespace-pre-wrap break-words rounded-[var(--radius-md)] bg-[var(--color-ink-50)] p-3 text-xs text-[var(--color-ink-700)]">{children}</p>
    </details>
  );
}
