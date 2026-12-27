import { useMemo, useState } from "react";
import { SectionHeader, StatusPill } from "@agent-vali/ui";
import { DEFAULT_OFFER_SETTINGS, discountProblem, offerTotals, sellUnit, type Discount } from "@core/offer_math";
import { defaultTopic, offerEmailTemplate, offerFileName, shortFirm, type OfferDoc } from "@core/offer_doc";
import { DEFAULT_LAYOUT } from "@core/offer_layout";
import { hideNames, leak } from "@core/offer_text";
import { addWorkingDays } from "@core/working_days";
import { addDays } from "@core/days";
import { useI18n } from "../i18n";
import { money } from "../format";
import { Field, Panel } from "../components/ui";
import { CLIENT, DEMO_TODAY, ITEMS, PROVIDERS, SELLER } from "../data/agent";
import { comparison } from "../data/agent-calc";
import { CoreNote } from "./quotes";

const roDay = (d: string) => d.split("-").reverse().join(".");

export function OfferPage() {
  const { t, lang } = useI18n();
  const [marginPct, setMargin] = useState(DEFAULT_OFFER_SETTINGS.marginPct);
  const [discountPct, setDiscount] = useState(0);
  const [transportInPrice, setTransportInPrice] = useState(true);
  const [mentions, setMentions] = useState("Pompele vin de la Nordflux, prețul de achiziție este 4.890,00 lei. Garanție 24 de luni.");

  const { ranking } = useMemo(() => comparison(), []);
  const pick = ranking.options.find((o) => o.key === "recommended") ?? ranking.options[0]!;
  const discount: Discount | null = discountPct > 0 ? { kind: "pct", value: discountPct } : null;
  const lines = pick.lines.map((l) => ({ costUnitRon: l.unitRon, qty: l.qty, marginPct }));
  const totals = offerTotals(lines, transportInPrice ? 0 : pick.deliveryRon, DEFAULT_OFFER_SETTINGS.vatPct, pick.deliveryRon, transportInPrice ? pick.deliveryRon : 0, discount);
  const discountIssue = discount ? discountProblem(discount, totals.beforeRon) : null;

  const ro = (n: number) => money(n, "ro");
  const descriptions = pick.lines.map((l) => ITEMS.find((i) => i.id === l.itemId)!.description);
  const number = "1482";
  const doc: OfferDoc = {
    number,
    dateText: roDay(DEMO_TODAY),
    validUntilText: roDay(addDays(DEMO_TODAY, DEFAULT_OFFER_SETTINGS.validityDays)),
    client: CLIENT.name,
    contact: CLIENT.contact,
    lines: pick.lines.map((l, i) => {
      const item = ITEMS.find((x) => x.id === l.itemId)!;
      return { description: item.description, qty: String(l.qty), unit: item.unit ?? "buc", unitText: ro(totals.lines[i]!.sellUnitRon), totalText: ro(totals.lines[i]!.totalRon), leadTimeText: l.leadTimeDays ? `${l.leadTimeDays} zile` : null };
    }),
    transportText: totals.transportRon ? ro(totals.transportRon) : null,
    discountText: discount ? `${discountPct}%: -${ro(totals.discountRon)}` : null,
    netText: ro(totals.netRon),
    vatPct: DEFAULT_OFFER_SETTINGS.vatPct,
    vatText: ro(totals.vatRon),
    grossText: ro(totals.grossRon),
    leadTimeText: pick.maxLeadDays ? `${pick.maxLeadDays} zile lucrătoare, până la ${roDay(addWorkingDays(DEMO_TODAY, pick.maxLeadDays))}` : null,
    paymentTerms: DEFAULT_OFFER_SETTINGS.paymentTerms,
    notes: null,
    seller: { name: SELLER.name, email: SELLER.email, phone: null },
  };
  const email = offerEmailTemplate(doc, SELLER.company);
  const fileName = offerFileName(CLIENT.name, DEMO_TODAY, defaultTopic(descriptions));
  const names = PROVIDERS.flatMap((p) => [p.name, shortFirm(p.name), p.name.split(" ")[0]!]);
  const costs = pick.lines.flatMap((l) => [l.unitRon, Math.round(l.unitRon * 100) / 100]);
  const problem = leak(mentions, names, costs);
  const L = DEFAULT_LAYOUT;
  const title = (L.texts.title ?? "").replace("{numar}", number).replace("{data}", roDay(DEMO_TODAY));
  const intro = (L.texts.intro ?? "").replace("{firma}", shortFirm(SELLER.company));

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={t({ en: "Client offer", ro: "Oferta către client" })}
        title={t({ en: "From the recommended quotes to the offer", ro: "De la ofertele recomandate la ofertă" })}
        meta={t({
          en: "Margin on cost per line, transport spread over the lines by their cost, discount off the total before VAT. Supplier names and costs never reach the client.",
          ro: "Adaos pe cost la fiecare linie, transportul împărțit pe linii după cost, discountul din total înainte de TVA. Numele furnizorilor și costurile nu ajung la client.",
        })}
      />
      <CoreNote files="offer_math.ts · offer_doc.ts · offer_layout.ts · offer_text.ts · working_days.ts" />

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title={t({ en: "Settings", ro: "Setări" })}>
          <div className="space-y-4">
            <Field label={t({ en: `Margin on cost: ${marginPct}%`, ro: `Adaos pe cost: ${marginPct}%` })}>
              <input type="range" min={0} max={60} value={marginPct} onChange={(e) => setMargin(Number(e.target.value))} className="w-full accent-[var(--color-brand-500)]" />
            </Field>
            <Field label={t({ en: `Discount: ${discountPct}%`, ro: `Discount: ${discountPct}%` })}>
              <input type="range" min={0} max={95} value={discountPct} onChange={(e) => setDiscount(Number(e.target.value))} className="w-full accent-[var(--color-brand-500)]" />
            </Field>
            {discountIssue && <StatusPill tone="danger">{discountIssue}</StatusPill>}
            <label className="flex items-center gap-2 text-sm text-[var(--color-ink-700)]">
              <input type="checkbox" checked={transportInPrice} onChange={(e) => setTransportInPrice(e.target.checked)} />
              {t({ en: "Transport inside the product prices", ro: "Transportul inclus în prețurile produselor" })}
            </label>
            <dl className="grid grid-cols-2 gap-y-1 border-t border-[var(--color-ink-100)] pt-3 text-sm">
              <dt className="text-[var(--color-ink-500)]">{t({ en: "Our cost", ro: "Costul nostru" })}</dt><dd className="tabular text-right">{totals.costRon === null ? "–" : money(totals.costRon, lang)}</dd>
              <dt className="text-[var(--color-ink-500)]">{t({ en: "Net price", ro: "Preț net" })}</dt><dd className="tabular text-right">{money(totals.netRon, lang)}</dd>
              <dt className="text-[var(--color-ink-500)]">{t({ en: "Profit", ro: "Profit" })}</dt><dd className="tabular text-right font-medium">{totals.profitRon === null ? "–" : money(totals.profitRon, lang)}</dd>
              <dt className="text-[var(--color-ink-500)]">{t({ en: "Margin on sale", ro: "Marjă pe vânzare" })}</dt><dd className="tabular text-right">{totals.marginOnSalePct ?? "–"}%</dd>
            </dl>
            <p className="text-xs text-[var(--color-ink-500)]">
              {t({ en: `Unit price check: ${pick.lines[0] ? `${money(pick.lines[0].unitRon, lang)} + ${marginPct}% = ${money(sellUnit(pick.lines[0].unitRon, marginPct), lang)} before transport` : ""}`, ro: `Verificare: ${pick.lines[0] ? `${money(pick.lines[0].unitRon, lang)} + ${marginPct}% = ${money(sellUnit(pick.lines[0].unitRon, marginPct), lang)} fără transport` : ""}` })}
            </p>
          </div>
        </Panel>

        <Panel title={t({ en: "Offer preview", ro: "Previzualizare ofertă" })} meta={<span className="font-mono">{fileName}</span>} className="lg:col-span-2">
          <article className="rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-white p-5 text-[13px] leading-relaxed text-black">
            <div className="flex justify-between text-xs text-[var(--color-ink-500)]">
              <span>{SELLER.company} · {SELLER.email}</span>
            </div>
            <h3 className="mt-3 text-center text-base font-bold">{title}</h3>
            <p className="mt-3"><b>{L.labels.client}</b> {CLIENT.name}<br /><b>{L.labels.contact}</b> {CLIENT.contact}</p>
            <p className="mt-2">{L.texts.greeting}<br />{intro}</p>
            <table className="mt-3 w-full border-collapse text-xs">
              <thead>
                <tr>{L.columns.map((c) => <th key={c.key} className="border border-black px-1.5 py-1 text-left">{c.label}{c.sub && <><br /><span className="font-normal">{c.sub}</span></>}</th>)}</tr>
              </thead>
              <tbody>
                {doc.lines.map((l, i) => (
                  <tr key={l.description}>
                    {L.columns.map((c) => (
                      <td key={c.key} className="border border-black px-1.5 py-1">
                        {{ nr: String(i + 1), name: l.description, unit: l.unit, qty: l.qty, price: l.unitText, total: l.totalText, leadTime: l.leadTimeText ?? "" }[c.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-2 ml-auto w-64 text-xs">
              {doc.transportText && <div className="flex justify-between"><span>Transport</span><span>{doc.transportText}</span></div>}
              {doc.discountText && <div className="flex justify-between"><span>{L.labels.discount}</span><span>{doc.discountText}</span></div>}
              <div className="flex justify-between font-bold"><span>{L.labels.total}</span><span>{doc.netText}</span></div>
              <div className="flex justify-between"><span>{L.labels.vat} {doc.vatPct}%</span><span>{doc.vatText}</span></div>
              <div className="flex justify-between"><span>{L.labels.gross}</span><span>{doc.grossText}</span></div>
            </div>
            <p className="mt-3 text-xs"><b>{L.labels.mentions}</b> {problem ? <span className="text-[var(--color-danger)]">[{t({ en: "blocked", ro: "blocat" })}]</span> : mentions}</p>
            <p className="mt-1 text-xs">{L.labels.leadTime}: {doc.leadTimeText} · {L.labels.validity}: {doc.validUntilText} · {L.labels.payment} {doc.paymentTerms}</p>
            <p className="mt-3">{L.texts.closing}<br />{L.texts.signoff}, {SELLER.name}</p>
          </article>
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t({ en: "Mentions written for the client", ro: "Mențiuni scrise pentru client" })} meta="leak() · hideNames()">
          <textarea value={mentions} onChange={(e) => setMentions(e.target.value)} rows={4} className="w-full rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] p-2 text-sm" />
          <div className="mt-2 text-sm">
            {problem ? <StatusPill tone="danger">{problem}</StatusPill> : <StatusPill tone="ok">{t({ en: "Safe to print", ro: "Se poate tipări" })}</StatusPill>}
          </div>
          <p className="mt-2 text-xs text-[var(--color-ink-500)]">
            {t({ en: "What the model sees of supplier text: ", ro: "Ce vede modelul din textul furnizorului: " })}
            <span className="font-mono">{hideNames(mentions, names)}</span>
          </p>
        </Panel>
        <Panel title={t({ en: "Email to the client", ro: "Emailul către client" })} meta="offerEmailTemplate()">
          <div className="text-sm font-medium text-[var(--color-ink-900)]">{email.subject}</div>
          <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] p-3 font-sans text-xs text-[var(--color-ink-700)]">{email.body}</pre>
        </Panel>
      </div>
    </div>
  );
}
