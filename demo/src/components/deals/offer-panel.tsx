import { useState } from "react";
import { CopyPlus, Pencil, Send, Trash2, Trophy } from "lucide-react";
import { Button, cn, StatusPill } from "@agent-vali/ui";
import { DEFAULT_WEIGHTS, OPTION_TITLE, type OptionKey, type Weights } from "@core/rank_quotes";
import { DEFAULT_OFFER_SETTINGS, discountProblem } from "@core/offer_math";
import { defaultTopic, offerEmailTemplate, offerFileName, shortFirm, type OfferDoc } from "@core/offer_doc";
import { DEFAULT_LAYOUT } from "@core/offer_layout";
import { leak } from "@core/offer_text";
import { addWorkingDays } from "@core/working_days";
import { addDays } from "@core/days";
import { useI18n, type Bi } from "../../i18n";
import { money } from "../../format";
import { RATES, SELLER } from "../../data/agent";
import { DEMO_TODAY, logEvent, supplierName, SUPPLIERS, updateDeal, type Deal, type Offer } from "../../data/deals";
import { comparison, offerFigures } from "../../data/agent-calc";
import { Box, ErrorLine, field, label, useFmt } from "./kit";

const OPTION_EN: Record<OptionKey, string> = { recommended: "Recommended", cheapest: "Lowest cost", fastest: "Fastest", single: "One supplier" };
const OFFER_STAGES = new Set(["Ofertă furnizor primită", "Ofertă trimisă", "Follow-Up"]);

const roDay = (d: string) => d.split("-").reverse().join(".");
const lei = (n: number) => money(n, "ro");

/**
 * Mirrors the real components/deals/offer-panel.tsx and offer-draft.tsx: the
 * comparison of the options, then the offer as its document with the figures
 * for the user beside it, then what was sent.
 */
export function OfferPanel({ deal }: { deal: Deal }) {
  const { t } = useI18n();
  const [weights, setWeights] = useState<Weights>(DEFAULT_WEIGHTS);
  if (!OFFER_STAGES.has(deal.stage) || !deal.quotes.some((q) => q.status === "confirmed")) return null;
  const o = deal.offer;
  if (!o) return <Comparison deal={deal} weights={weights} onWeights={setWeights} />;
  return (
    <div className="flex flex-col gap-4">
      {o.status === "draft" ? <DraftOffer deal={deal} offer={o} weights={weights} /> : <ShownOffer deal={deal} offer={o} weights={weights} />}
      {o.status === "draft" && (
        <details>
          <summary className="min-h-8 cursor-pointer text-sm font-medium text-[var(--color-brand-700)]">{t({ en: "The price comparison", ro: "Comparația prețurilor" })}</summary>
          <div className="mt-2">
            <Comparison deal={deal} weights={weights} onWeights={setWeights} />
          </div>
        </details>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- comparison

function Comparison({ deal, weights, onWeights }: { deal: Deal; weights: Weights; onWeights: (w: Weights) => void }) {
  const f = useFmt();
  const { t, lang } = f;
  const { ranking } = comparison(deal, weights);
  const title = (k: OptionKey) => (lang === "en" ? OPTION_EN[k] : OPTION_TITLE[k]);
  const missing = ranking.missing.map((id) => deal.items.find((i) => i.id === id)?.description ?? id);
  const build = (key: OptionKey) =>
    updateDeal(deal.id, (d) =>
      logEvent(
        {
          ...d,
          status: "offer_draft",
          offer: {
            number: "1482", status: "draft", optionKey: key, marginPct: DEFAULT_OFFER_SETTINGS.marginPct, lineMargins: {}, discountPct: 0, transportInPrice: true,
            validityDays: DEFAULT_OFFER_SETTINGS.validityDays, notes: "", sentDay: null, to: `achizitii@${d.id}.example.com`, toName: d.contact,
          },
        },
        `Offer 1482 built from the “${OPTION_EN[key]}” option`,
        `Oferta 1482 construită din varianta „${OPTION_TITLE[key]}”`,
      ),
    );
  return (
    <Box title={t({ en: "The price comparison", ro: "Comparația prețurilor" })}>
      {missing.length > 0 && (
        <p className="mb-2 text-sm text-[var(--color-ink-700)]">
          {t({ en: "No confirmed price: ", ro: "Fără preț confirmat: " })}
          {missing.join("; ")}. {t({ en: "Confirm the prices below.", ro: "Confirmă prețurile mai jos." })}
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {ranking.options.map((o) => {
          const best = o.key === "recommended";
          return (
            <article key={o.key} className={`flex flex-col gap-2 rounded-[var(--radius-md)] border p-4 ${best ? "border-[var(--color-brand-500)] bg-[var(--color-brand-50)]" : "border-[var(--color-ink-100)]"}`} aria-label={title(o.key)}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--color-ink-900)]">
                  {best && <Trophy className="size-4 text-[var(--color-brand-600)]" aria-hidden />}
                  {title(o.key)}
                </h3>
                {o.alsoKeys.length > 0 && <span className="text-xs text-[var(--color-ink-500)]">{t({ en: "and ", ro: "și " })}{o.alsoKeys.map(title).join(", ").toLowerCase()}</span>}
              </div>
              <p className="text-xl font-semibold tabular-nums text-[var(--color-ink-900)]">{f.cur(o.totalRon)}</p>
              <p className="text-xs text-[var(--color-ink-500)]">
                {t({ en: "pieces ", ro: "piese " })}
                {f.cur(o.itemsRon)}
                {o.deliveryRon > 0 && ` + transport ${f.cur(o.deliveryRon)}`} · {o.maxLeadDays === null ? t({ en: "lead time unknown", ro: "termen necunoscut" }) : f.days(o.maxLeadDays)}
                {o.avgRating !== null && ` · rating ${f.num(o.avgRating)}`}
              </p>
              <p className="text-xs text-[var(--color-ink-700)]">{o.reasons.join(" · ")}</p>
              <ul className="flex flex-col gap-1 border-t border-[var(--color-ink-100)] pt-2 text-xs">
                {o.lines.map((l) => {
                  const item = deal.items.find((i) => i.id === l.itemId)?.description ?? l.itemId;
                  return (
                    <li key={l.itemId} className="flex justify-between gap-2">
                      <span className="min-w-0 truncate text-[var(--color-ink-700)]" title={`${item} · ${supplierName(l.providerId)}`}>
                        {item} <span className="text-[var(--color-ink-500)]">· {supplierName(l.providerId)}</span>
                      </span>
                      <span className="shrink-0 tabular-nums text-[var(--color-ink-900)]">{f.cur(l.lineRon)}</span>
                    </li>
                  );
                })}
              </ul>
              {!deal.offer && (
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button variant={best ? "primary" : "secondary"} size="sm" onClick={() => build(o.key)}>
                    {t({ en: "Build the offer", ro: "Construiește oferta" })}
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-[var(--color-ink-500)]">
        {t({ en: "Totals in lei, with transport once per supplier. Exchange rates of ", ro: "Totaluri în lei, cu transportul o dată pe furnizor. Curs BNR din " })}
        {f.day(DEMO_TODAY)}: <span className="font-mono">EUR {RATES.EUR} · USD {RATES.USD}</span>.
      </p>
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-[var(--color-brand-700)]">{t({ en: "Weights (from Settings): move them to re-rank", ro: "Ponderi (din Setări): mută-le ca să reordonezi" })}</summary>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {(["price", "time", "rating"] as const).map((k) => (
            <label key={k} className="block text-sm">
              <span className="flex justify-between text-[var(--color-ink-700)]">
                {t({ price: { en: "Price", ro: "Preț" }, time: { en: "Lead time", ro: "Termen" }, rating: { en: "Supplier rating", ro: "Rating furnizor" } }[k])}
                <span className="tabular font-mono">{weights[k].toFixed(2)}</span>
              </span>
              <input type="range" min={0} max={1} step={0.05} value={weights[k]} onChange={(e) => onWeights({ ...weights, [k]: Number(e.target.value) })} className="mt-1 w-full accent-[var(--color-brand-500)]" />
            </label>
          ))}
        </div>
      </details>
    </Box>
  );
}

// ---------------------------------------------------------------- the document

function docOf(deal: Deal, o: Offer, weights: Weights) {
  const fig = offerFigures(deal, weights);
  if (!fig) return null;
  const { pick, totals, discount } = fig;
  const day = o.sentDay ?? DEMO_TODAY;
  const doc: OfferDoc = {
    number: o.number,
    dateText: roDay(day),
    validUntilText: roDay(addDays(day, o.validityDays)),
    client: deal.client ?? deal.name,
    contact: deal.contact,
    lines: pick.lines.map((l, i) => {
      const item = deal.items.find((x) => x.id === l.itemId)!;
      return { description: item.description, qty: String(l.qty).replace(".", ","), unit: item.unit ?? "buc", unitText: lei(totals.lines[i]!.sellUnitRon), totalText: lei(totals.lines[i]!.totalRon), leadTimeText: l.leadTimeDays ? `${l.leadTimeDays} zile` : null };
    }),
    transportText: totals.transportRon ? lei(totals.transportRon) : null,
    discountText: discount ? `${o.discountPct}%: -${lei(totals.discountRon)}` : null,
    netText: lei(totals.netRon),
    vatPct: DEFAULT_OFFER_SETTINGS.vatPct,
    vatText: lei(totals.vatRon),
    grossText: lei(totals.grossRon),
    leadTimeText: pick.maxLeadDays ? `${pick.maxLeadDays} zile lucrătoare, până la ${roDay(addWorkingDays(day, pick.maxLeadDays))}` : null,
    paymentTerms: DEFAULT_OFFER_SETTINGS.paymentTerms,
    notes: o.notes || null,
    seller: { name: SELLER.name, email: SELLER.email, phone: null },
  };
  // Supplier names and costs must never reach the client (offer_text.ts).
  const names = SUPPLIERS.flatMap((p) => [p.name, shortFirm(p.name), p.name.split(" ")[0]!]);
  const costs = pick.lines.flatMap((l) => [l.unitRon, Math.round(l.unitRon * 100) / 100]);
  const problem = o.notes ? leak(o.notes, names, costs) : null;
  const fileName = offerFileName(doc.client, day, defaultTopic(doc.lines.map((l) => l.description)));
  return { ...fig, doc, problem, fileName, email: offerEmailTemplate(doc, SELLER.company) };
}

/** The offer as the client gets it, drawn from the same layout the app's PDF uses (offer_layout.ts). */
function OfferSheet({ doc, problem, fileName, note }: { doc: OfferDoc; problem: string | null; fileName: string; note?: string }) {
  const { t } = useI18n();
  const L = DEFAULT_LAYOUT;
  const title = (L.texts.title ?? "").replace("{numar}", doc.number).replace("{data}", doc.dateText);
  const intro = (L.texts.intro ?? "").replace("{firma}", shortFirm(SELLER.company));
  return (
    <figure className="min-w-0">
      <article className="rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-white p-5 text-[13px] leading-relaxed text-black shadow-[var(--shadow-sm)]">
        <div className="flex justify-between text-xs text-[var(--color-ink-500)]">
          <span>
            {SELLER.company} · {SELLER.email}
          </span>
        </div>
        <h3 className="mt-3 text-center text-base font-bold">{title}</h3>
        <p className="mt-3">
          <b>{L.labels.client}</b> {doc.client}
          {doc.contact && (
            <>
              <br />
              <b>{L.labels.contact}</b> {doc.contact}
            </>
          )}
        </p>
        <p className="mt-2">
          {L.texts.greeting}
          <br />
          {intro}
        </p>
        <div className="overflow-x-auto">
          <table className="mt-3 w-full border-collapse text-xs">
            <thead>
              <tr>
                {L.columns.map((c) => (
                  <th key={c.key} className="border border-black px-1.5 py-1 text-left">
                    {c.label}
                    {c.sub && (
                      <>
                        <br />
                        <span className="font-normal">{c.sub}</span>
                      </>
                    )}
                  </th>
                ))}
              </tr>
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
        </div>
        <div className="mt-2 ml-auto w-64 max-w-full text-xs">
          {doc.transportText && (
            <div className="flex justify-between">
              <span>Transport</span>
              <span>{doc.transportText}</span>
            </div>
          )}
          {doc.discountText && (
            <div className="flex justify-between">
              <span>{L.labels.discount}</span>
              <span>{doc.discountText}</span>
            </div>
          )}
          <div className="flex justify-between font-bold">
            <span>{L.labels.total}</span>
            <span>{doc.netText}</span>
          </div>
          <div className="flex justify-between">
            <span>
              {L.labels.vat} {doc.vatPct}%
            </span>
            <span>{doc.vatText}</span>
          </div>
          <div className="flex justify-between">
            <span>{L.labels.gross}</span>
            <span>{doc.grossText}</span>
          </div>
        </div>
        {doc.notes && (
          <p className="mt-3 text-xs">
            <b>{L.labels.mentions}</b> {problem ? <span className="text-[var(--color-danger)]">[{t({ en: "blocked", ro: "blocat" })}]</span> : doc.notes}
          </p>
        )}
        <p className="mt-1 text-xs">
          {L.labels.leadTime}: {doc.leadTimeText ?? "–"} · {L.labels.validity}: {doc.validUntilText} · {L.labels.payment} {doc.paymentTerms}
        </p>
        <p className="mt-3">
          {L.texts.closing}
          <br />
          {L.texts.signoff}, {doc.seller.name}
        </p>
      </article>
      <figcaption className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-[var(--color-ink-500)]">
        <span className="font-mono">{fileName}</span>
        {note && <span>{note}</span>}
      </figcaption>
    </figure>
  );
}

// ---------------------------------------------------------------- the draft

function DraftOffer({ deal, offer: o, weights }: { deal: Deal; offer: Offer; weights: Weights }) {
  const f = useFmt();
  const { t } = f;
  const [editing, setEditing] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const x = docOf(deal, o, weights);
  if (!x) return null;
  const set = (patch: Partial<Offer>) => updateDeal(deal.id, (d) => (d.offer ? { ...d, offer: { ...d.offer, ...patch } } : d));
  const discountIssue = x.discount ? discountProblem(x.discount, x.totals.beforeRon) : null;
  const send = () => {
    updateDeal(deal.id, (d) => {
      const sent = {
        ...d,
        stage: "Ofertă trimisă" as const,
        stageEntered: DEMO_TODAY,
        status: "offer_sent" as const,
        offerNetRon: x.totals.netRon,
        amount: Math.round(x.totals.netRon),
        offer: d.offer ? { ...d.offer, status: "sent" as const, sentDay: DEMO_TODAY } : null,
        followUp: {
          count: 0,
          max: 3,
          status: { en: "The first follow-up goes out in 3 working days if the client doesn't reply.", ro: "Primul follow-up pleacă în 3 zile lucrătoare, dacă clientul nu răspunde." },
          replies: [],
          draft: null,
          sent: [{ id: "offer", title: { en: "Offer", ro: "Oferta" }, subject: x.email.subject, at: `${DEMO_TODAY} ${new Date().toTimeString().slice(0, 5)}`, source: { en: "from the app", ro: "din aplicație" } }],
        },
      };
      return logEvent(logEvent(sent, `Offer ${o.number} sent to ${o.toName ?? o.to} (demo: nothing left)`, `Oferta ${o.number} trimisă către ${o.toName ?? o.to} (demo: nu pleacă nimic)`), "Moved to “Offer sent”", "Mutată în „Ofertă trimisă”", "Agent Vali");
    });
    setDone(t({ en: "Sent. In the demo no email leaves.", ro: "Trimisă. În demo nu pleacă niciun email." }));
  };
  return (
    <Box
      title={t({ en: `Offer ${o.number}`, ro: `Oferta ${o.number}` })}
      actions={
        <>
          <Button size="sm" variant="ghost" onClick={() => updateDeal(deal.id, (d) => ({ ...d, offer: null, status: "quotes_ready" }))}>
            <Trash2 className="size-4" aria-hidden />
            {t({ en: "Drop the draft", ro: "Renunță la ciornă" })}
          </Button>
          <Button size="sm" variant="secondary" aria-expanded={editing} onClick={() => setEditing(!editing)}>
            <Pencil className="size-4" aria-hidden />
            {editing ? t({ en: "Hide the form", ro: "Ascunde formularul" }) : t({ en: "Edit", ro: "Editează" })}
          </Button>
        </>
      }
    >
      <div className="@container">
        <div className={cn("grid items-start gap-5", editing ? "@4xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]" : "@4xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}>
          <div className="min-w-0 @4xl:sticky @4xl:top-12">
            <OfferSheet doc={x.doc} problem={x.problem} fileName={x.fileName} note={t({ en: "The document is in Romanian, as the client gets it.", ro: "" }) || undefined} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {!editing ? (
              <Internal deal={deal} x={x} />
            ) : (
              <div className="flex flex-col gap-4">
                <ol className="flex flex-col gap-3">
                  {x.pick.lines.map((l, i) => {
                    const item = deal.items.find((it) => it.id === l.itemId)!;
                    return (
                      <li key={l.itemId} className="rounded-[var(--radius-md)] border border-[var(--color-ink-200)] p-3">
                        <p className="text-sm text-[var(--color-ink-900)]">
                          <span className="tabular-nums text-[var(--color-ink-500)]">{i + 1}.</span> {item.description}
                        </p>
                        <div className="mt-2 grid grid-cols-2 gap-2 @md:grid-cols-3">
                          <Field text={t({ en: "Quantity", ro: "Cantitate" })}>
                            <input className={`${field} h-9`} value={f.num(l.qty)} disabled />
                          </Field>
                          <Field text={t({ en: "Margin %", ro: "Marjă %" })}>
                            <input
                              className={`${field} h-9`}
                              type="number"
                              min={0}
                              max={200}
                              value={x.margins[i]}
                              onChange={(e) => set({ lineMargins: { ...o.lineMargins, [l.itemId]: Number(e.target.value) || 0 } })}
                            />
                          </Field>
                        </div>
                        <p className="mt-1 text-xs tabular-nums text-[var(--color-ink-500)]">
                          {t({ en: "Now: cost ", ro: "Acum: cost " })}
                          {f.cur(l.unitRon)}, {t({ en: "price ", ro: "preț " })}
                          {f.cur(x.totals.lines[i]!.sellUnitRon)}, {t({ en: "value ", ro: "valoare " })}
                          {f.cur(x.totals.lines[i]!.totalRon)}
                        </p>
                      </li>
                    );
                  })}
                </ol>
                <div className="grid grid-cols-2 gap-3 border-t border-[var(--color-ink-100)] pt-4">
                  <Field text={t({ en: "Margin on all lines (%)", ro: "Marjă pe toate (%)" })}>
                    <input className={field} type="number" min={0} max={200} value={o.marginPct} onChange={(e) => set({ marginPct: Number(e.target.value) || 0, lineMargins: {} })} />
                  </Field>
                  <Field text={t({ en: "Discount off the total (%)", ro: "Discount din total (%)" })}>
                    <input className={field} type="number" min={0} max={100} value={o.discountPct} onChange={(e) => set({ discountPct: Number(e.target.value) || 0 })} />
                  </Field>
                  <Field text={t({ en: "Valid for (days)", ro: "Valabilă (zile)" })}>
                    <input className={field} type="number" min={1} max={120} value={o.validityDays} onChange={(e) => set({ validityDays: Number(e.target.value) || 1 })} />
                  </Field>
                  <label className="flex min-h-10 items-center gap-2 self-end text-sm text-[var(--color-ink-700)]">
                    <input type="checkbox" className="size-4 accent-[var(--color-brand-600)]" checked={o.transportInPrice} onChange={(e) => set({ transportInPrice: e.target.checked })} />
                    {t({ en: "Transport inside the prices", ro: "Transport inclus în prețuri" })}
                  </label>
                  <Field text={t({ en: "Notes on the offer (in Romanian, for the client)", ro: "Mențiuni pe ofertă" })} wide>
                    <textarea className={`${field} h-auto min-h-20 py-2`} value={o.notes} placeholder="Garanție 24 de luni." onChange={(e) => set({ notes: e.target.value })} />
                  </Field>
                </div>
                {discountIssue && <ErrorLine text={discountIssue} />}
                {x.problem && (
                  <ErrorLine
                    text={`${t({ en: "The notes would show the client what the offer must hide: ", ro: "Mențiunile i-ar arăta clientului ce oferta trebuie să ascundă: " })}${x.problem}`}
                  />
                )}
                <div className="flex flex-col gap-3 border-t border-[var(--color-ink-100)] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--color-ink-900)]">{t({ en: "The email to the client", ro: "Emailul către client" })}</h3>
                    <span className="text-xs text-[var(--color-ink-500)]">{t({ en: "From the template", ro: "Din șablon" })}</span>
                  </div>
                  <Field text={t({ en: "To (email)", ro: "Către (email)" })}>
                    <input className={field} value={o.to ?? ""} onChange={(e) => set({ to: e.target.value })} />
                  </Field>
                  <Field text={t({ en: "Subject", ro: "Subiect" })}>
                    <input className={field} value={x.email.subject} disabled />
                  </Field>
                  <Field text={t({ en: "Text", ro: "Text" })}>
                    <textarea className={`${field} h-auto min-h-48 py-2`} value={x.email.body} disabled />
                  </Field>
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button disabled={!!x.problem || !!discountIssue || !o.to} onClick={send}>
                <Send className="size-4" aria-hidden />
                {t({ en: "Send the offer", ro: "Trimite oferta" })}
              </Button>
              <span className="text-xs text-[var(--color-ink-500)]">{o.to ? t({ en: `To ${o.toName ?? ""} <${o.to}>`, ro: `Către ${o.toName ?? ""} <${o.to}>` }) : t({ en: "The offer has no client address.", ro: "Oferta nu are adresa clientului." })}</span>
            </div>
            {done && <p className="text-sm text-[var(--color-ok)]">{done}</p>}
          </div>
        </div>
      </div>
    </Box>
  );
}

function Field({ text, wide, children }: { text: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1", wide && "col-span-2")}>
      <span className={label}>{text}</span>
      {children}
    </label>
  );
}

type Doc = NonNullable<ReturnType<typeof docOf>>;

/** Costs, margin and profit: for the user, never on the document. */
function Internal({ deal, x }: { deal: Deal; x: Doc }) {
  const f = useFmt();
  const { t } = f;
  const tt = x.totals;
  const rows: Array<[string, string, string?]> = [
    ...(tt.discountRon ? ([[t({ en: "Before the discount", ro: "Înainte de discount" }), f.cur(tt.beforeRon)], ["Discount", `−${f.cur(tt.discountRon)}`]] as Array<[string, string]>) : []),
    [t({ en: "Total excl. VAT", ro: "Total fără TVA" }), f.cur(tt.netRon)],
    [t({ en: `VAT ${DEFAULT_OFFER_SETTINGS.vatPct}%`, ro: `TVA ${DEFAULT_OFFER_SETTINGS.vatPct}%` }), f.cur(tt.vatRon)],
    [t({ en: "Total incl. VAT", ro: "Total cu TVA" }), f.cur(tt.grossRon), "font-semibold"],
    [t({ en: "Total cost", ro: "Cost total" }), tt.costRon !== null ? f.cur(tt.costRon) : "—", "text-[var(--color-ink-500)]"],
    [
      t({ en: "Profit (margin on sale)", ro: "Profit (marjă din vânzare)" }),
      tt.profitRon !== null ? `${f.cur(tt.profitRon)} (${tt.marginOnSalePct ?? "–"}%)` : "—",
      (tt.marginOnSalePct ?? 100) < 10 ? "text-[var(--color-danger)]" : "text-[var(--color-ink-500)]",
    ],
  ];
  return (
    <section aria-label={t({ en: "Only for you", ro: "Doar pentru tine" })} className="rounded-[var(--radius-md)] bg-[var(--color-ink-50)] p-4 text-sm">
      <h3 className="mb-2 text-xs font-medium text-[var(--color-ink-500)]">{t({ en: "Only for you, not on the document", ro: "Doar pentru tine, nu apare pe PDF" })}</h3>
      <ul className="divide-y divide-[var(--color-ink-100)]">
        {x.pick.lines.map((l, i) => {
          const item = deal.items.find((it) => it.id === l.itemId)!;
          return (
            <li key={l.itemId} className="py-2 first:pt-0">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 break-words text-[var(--color-ink-900)]">{item.description}</span>
                <span className="shrink-0 font-medium tabular-nums">{f.cur(tt.lines[i]!.totalRon)}</span>
              </div>
              <p className="text-xs tabular-nums text-[var(--color-ink-500)]">
                cost {f.cur(l.unitRon)} / {item.unit ?? "buc"} · {t({ en: "margin", ro: "marjă" })} {x.margins[i]}% · {supplierName(l.providerId)}
              </p>
            </li>
          );
        })}
      </ul>
      <dl className="mt-2 flex flex-col gap-0.5 border-t border-[var(--color-ink-200)] pt-2 text-sm">
        {rows.map(([k, value, look]) => (
          <div key={k} className={cn("flex justify-between gap-2", look)}>
            <dt>{k}</dt>
            <dd className="text-right tabular-nums">{value}</dd>
          </div>
        ))}
        <p className="mt-1 text-xs text-[var(--color-ink-500)]">
          {t({ en: "Valid until ", ro: "Valabilă până " })}
          {f.day(addDays(DEMO_TODAY, deal.offer?.validityDays ?? 15))}.
        </p>
      </dl>
    </section>
  );
}

// ---------------------------------------------------------------- sent

function ShownOffer({ deal, offer: o, weights }: { deal: Deal; offer: Offer; weights: Weights }) {
  const f = useFmt();
  const { t } = f;
  const x = docOf(deal, o, weights);
  if (!x) return null;
  const facts: Bi[] = [
    { en: `Valid until ${f.day(addDays(o.sentDay ?? DEMO_TODAY, o.validityDays))}`, ro: `Valabilă până ${f.day(addDays(o.sentDay ?? DEMO_TODAY, o.validityDays))}` },
    ...(x.doc.leadTimeText ? [{ en: `Delivery: ${x.doc.leadTimeText}`, ro: `Livrare: ${x.doc.leadTimeText}` }] : []),
    { en: `Payment: ${x.doc.paymentTerms}`, ro: `Plată: ${x.doc.paymentTerms}` },
  ];
  return (
    <>
      <Box
        title={t({ en: `Offer ${o.number} sent`, ro: `Oferta ${o.number} trimisă` })}
        actions={
          <Button size="sm" variant="secondary" onClick={() => updateDeal(deal.id, (d) => (d.offer ? logEvent({ ...d, offer: { ...d.offer, status: "draft", sentDay: null } }, "New version of the offer", "Versiune nouă a ofertei") : d))}>
            <CopyPlus className="size-4" aria-hidden />
            {t({ en: "Make a new version", ro: "Fă o versiune nouă" })}
          </Button>
        }
      >
        <p className="mb-3 text-sm text-[var(--color-ink-700)]">
          {o.sentDay && f.day(o.sentDay)} {t({ en: "to", ro: "către" })} {o.toName ? `${o.toName} <${o.to}>` : o.to}. Total {x.doc.netText} {t({ en: "excl. VAT", ro: "fără TVA" })}, {x.doc.grossText} {t({ en: "incl. VAT", ro: "cu TVA" })}.
        </p>
        <div className="max-w-3xl">
          <OfferSheet doc={x.doc} problem={x.problem} fileName={x.fileName} note={t({ en: "The file the client got.", ro: "Fișierul primit de client." })} />
        </div>
      </Box>
      <Box title={t({ en: `What offer ${o.number} holds`, ro: `Ce conține oferta ${o.number}` })}>
        <ul className="divide-y divide-[var(--color-ink-100)] text-sm">
          {x.doc.lines.map((l) => (
            <li key={l.description} className="flex flex-wrap justify-between gap-x-3 py-1.5">
              <span className="min-w-0 break-words text-[var(--color-ink-900)]">{l.description}</span>
              <span className="tabular-nums text-[var(--color-ink-700)]">
                {l.qty} {l.unit} × {l.unitText} = <span className="font-medium text-[var(--color-ink-900)]">{l.totalText}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 border-t border-[var(--color-ink-100)] pt-2 text-sm tabular-nums text-[var(--color-ink-900)]">
          <span className="font-semibold">
            Total {f.cur(x.totals.netRon)} {t({ en: "excl. VAT", ro: "fără TVA" })}
          </span>{" "}
          · {f.cur(x.totals.grossRon)} {t({ en: "incl. VAT", ro: "cu TVA" })} · profit {x.totals.profitRon !== null ? f.cur(x.totals.profitRon) : "—"}
        </p>
        <p className="mt-1 text-xs break-words text-[var(--color-ink-500)]">{facts.map((b) => t(b)).join(" · ")}</p>
        {o.status !== "sent" && <StatusPill tone="warn">{t({ en: "Not sent", ro: "Netrimisă" })}</StatusPill>}
      </Box>
    </>
  );
}
