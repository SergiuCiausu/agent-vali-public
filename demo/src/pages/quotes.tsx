import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { cn, SectionHeader, StatusPill, type StatusTone } from "@agent-vali/ui";
import { DEFAULT_WEIGHTS, OPTION_TITLE, type Weights } from "@core/rank_quotes";
import { useI18n } from "../i18n";
import { href } from "../router";
import { money, num } from "../format";
import { Panel } from "../components/ui";
import { CLIENT, ITEMS, PROVIDERS, QUOTES, RATES } from "../data/agent";
import { comparison, itemName, providerName } from "../data/agent-calc";

const OPTION_EN = { recommended: "Recommended", cheapest: "Lowest total", fastest: "Fastest", single: "One supplier" } as const;

const STATE_TONE: Record<string, StatusTone> = { done: "ok", partial: "warn", waiting: "neutral", late: "danger", to_check: "warn", declined: "neutral" };

export function CoreNote({ files }: { files: string }) {
  const { t } = useI18n();
  return (
    <p className="text-xs text-[var(--color-ink-500)]">
      {t({ en: "Runs the real code: ", ro: "Rulează codul real: " })}
      <code className="font-mono text-[var(--color-ink-700)]">{files}</code>
      {t({ en: ". Reasons and labels it returns are in Romanian, as in the app.", ro: "." })}
    </p>
  );
}

export function QuotesPage() {
  const { t, lang } = useI18n();
  const [w, setW] = useState<Weights>(DEFAULT_WEIGHTS);
  const { pieces, ranking, progress, readiness } = useMemo(() => comparison(w), [w]);
  const quote = (id: string) => QUOTES.find((q) => q.id === id)!;
  const lei = (n: number | null) => (n === null ? "–" : money(n, lang));

  return (
    <div className="space-y-6">
      <SectionHeader
        eyebrow={t({ en: "Supplier quotes", ro: "Oferte de la furnizori" })}
        title={t({ en: `Compare prices for ${CLIENT.name}`, ro: `Compară prețurile pentru ${CLIENT.name}` })}
        meta={t({
          en: "Every price is put on the same footing: lei at the exchange rate, without VAT, per the piece's unit, whole packs, plus each supplier's transport.",
          ro: "Fiecare preț e adus la aceeași bază: lei la cursul BNR, fără TVA, pe unitatea piesei, pachete întregi, plus transportul fiecărui furnizor.",
        })}
        actions={
          <a href={href.offer} className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-brand-500)] px-3 text-sm font-medium text-white hover:bg-[var(--color-brand-600)]">
            {t({ en: "Build the offer", ro: "Fă oferta" })} <ArrowRight className="size-4" aria-hidden />
          </a>
        }
      />
      <CoreNote files="compare_quotes.ts · rank_quotes.ts · fx_rates.ts · offer_progress.ts · quote_rules.ts" />

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title={t({ en: "Requests sent", ro: "Cereri trimise" })} meta={`${progress.done}/${progress.asked}`} className="lg:col-span-2">
          <ul className="divide-y divide-[var(--color-ink-100)]">
            {progress.suppliers.map((s) => (
              <li key={s.rfqId} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="font-medium text-[var(--color-ink-900)]">{s.provider}</span>
                <span className="flex items-center gap-2 text-xs text-[var(--color-ink-500)]">
                  {s.deadline && <span className="font-mono">{t({ en: "reply by", ro: "răspuns până" })} {s.deadline}</span>}
                  <StatusPill tone={STATE_TONE[s.state] ?? "neutral"}>{s.state}</StatusPill>
                  <span className="font-mono">{t({ en: "next:", ro: "pas:" })} {s.next}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-[var(--color-ink-500)]">
            {readiness.ready
              ? t({ en: "Every piece has a confirmed price and no request is still waiting.", ro: "Fiecare piesă are un preț confirmat și nicio cerere nu mai așteaptă." })
              : t({
                  en: `Not ready to close the comparison: ${readiness.missing.length} piece(s) without a confirmed price, ${readiness.waiting.length} request(s) still inside their 2-working-day reply window.`,
                  ro: `Comparația nu e gata: ${readiness.missing.length} piese fără preț confirmat, ${readiness.waiting.length} cereri încă în cele 2 zile lucrătoare de răspuns.`,
                })}
          </p>
        </Panel>

        <Panel title={t({ en: "Weights", ro: "Ponderi" })} meta={t({ en: "move to re-rank", ro: "mută ca să reordonezi" })}>
          {(["price", "time", "rating"] as const).map((k) => (
            <label key={k} className="mb-3 block text-sm">
              <span className="flex justify-between text-[var(--color-ink-700)]">
                {t({ price: { en: "Price", ro: "Preț" }, time: { en: "Lead time", ro: "Termen" }, rating: { en: "Supplier rating", ro: "Rating furnizor" } }[k])}
                <span className="tabular font-mono">{w[k].toFixed(2)}</span>
              </span>
              <input type="range" min={0} max={1} step={0.05} value={w[k]} onChange={(e) => setW({ ...w, [k]: Number(e.target.value) })} className="mt-1 w-full accent-[var(--color-brand-500)]" />
            </label>
          ))}
          <p className="text-xs text-[var(--color-ink-500)]">
            {t({ en: "Rates used: ", ro: "Cursuri: " })}
            <span className="font-mono">EUR {RATES.EUR} · USD {RATES.USD}</span>
          </p>
        </Panel>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {ranking.options.map((o) => (
          <Panel key={o.key} title={lang === "en" ? OPTION_EN[o.key] : OPTION_TITLE[o.key]} meta={o.alsoKeys.length ? `= ${o.alsoKeys.map((k) => (lang === "en" ? OPTION_EN[k] : OPTION_TITLE[k])).join(", ")}` : undefined} className={cn(o.key === "recommended" && "ring-2 ring-[var(--color-brand-500)]")}>
            <div className="tabular text-2xl font-semibold text-[var(--color-ink-900)]">{money(o.totalRon, lang)}</div>
            <div className="mt-1 text-xs text-[var(--color-ink-500)]">
              {t({ en: "items", ro: "produse" })} {money(o.itemsRon, lang)} · {t({ en: "transport", ro: "transport" })} {money(o.deliveryRon, lang)}
            </div>
            <div className="mt-1 text-xs text-[var(--color-ink-500)]">
              {o.maxLeadDays === null ? t({ en: "lead time unknown", ro: "termen necunoscut" }) : t({ en: `ready in ${o.maxLeadDays} days`, ro: `gata în ${o.maxLeadDays} zile` })} · {o.providerIds.map(providerName).join(", ")}
            </div>
            <ul className="mt-2 list-inside list-disc text-xs text-[var(--color-ink-700)]">
              {o.reasons.map((r) => <li key={r}>{r}</li>)}
            </ul>
          </Panel>
        ))}
      </div>

      {pieces.map((p) => {
        const item = ITEMS.find((i) => i.id === p.itemId)!;
        return (
          <Panel key={p.itemId} title={itemName(p.itemId)} meta={`${num(item.qty ?? 0, lang)} ${item.unit}`} bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-[var(--color-ink-500)]">
                  <tr className="border-b border-[var(--color-ink-100)]">
                    <th className="px-4 py-2 font-medium">{t({ en: "Supplier", ro: "Furnizor" })}</th>
                    <th className="px-4 py-2 font-medium">{t({ en: "As quoted", ro: "Cum a ofertat" })}</th>
                    <th className="px-4 py-2 text-right font-medium">{t({ en: "Per unit, net", ro: "Pe unitate, fără TVA" })}</th>
                    <th className="px-4 py-2 text-right font-medium">{t({ en: "Transport share", ro: "Parte transport" })}</th>
                    <th className="px-4 py-2 text-right font-medium">Total</th>
                    <th className="px-4 py-2 text-right font-medium">{t({ en: "Days", ro: "Zile" })}</th>
                    <th className="px-4 py-2 font-medium">{t({ en: "Why / flags", ro: "De ce / semnale" })}</th>
                  </tr>
                </thead>
                <tbody>
                  {p.rows.map((r) => {
                    const q = quote(r.quoteId);
                    const prov = PROVIDERS.find((x) => x.id === r.providerId);
                    return (
                      <tr key={r.quoteId} className={cn("border-b border-[var(--color-ink-100)] last:border-0", r.best && "bg-[var(--color-brand-50)]", r.superseded && "text-[var(--color-ink-400)] line-through")}>
                        <td className="px-4 py-2">
                          <div className="font-medium">{providerName(r.providerId)}</div>
                          <div className="text-xs text-[var(--color-ink-500)]">{prov ? t(prov.channel) : ""}</div>
                        </td>
                        <td className="px-4 py-2 font-mono text-xs">
                          {q.unitPrice} {q.currency}/{q.packQty ? `${q.unit} (${q.packQty} m)` : q.unit}
                          {q.deliveryCost ? ` + ${q.deliveryCost} ${q.currency}` : ""}
                        </td>
                        <td className="tabular px-4 py-2 text-right">{lei(r.unitRonNet)}</td>
                        <td className="tabular px-4 py-2 text-right">{lei(r.deliveryShareRon)}</td>
                        <td className="tabular px-4 py-2 text-right font-medium">{lei(r.totalRon)}</td>
                        <td className="tabular px-4 py-2 text-right">{r.leadTimeDays ?? "–"}</td>
                        <td className="px-4 py-2 text-xs">
                          <div className="flex flex-wrap gap-1">
                            {r.best && <StatusPill tone="ok">{t({ en: "best", ro: "cea mai bună" })}</StatusPill>}
                            {r.kind === "listat" && <StatusPill tone="warn">{t({ en: "website price", ro: "preț de pe site" })}</StatusPill>}
                            {r.expired && <StatusPill tone="danger">{t({ en: "expired", ro: "expirată" })}</StatusPill>}
                          </div>
                          {[...r.reasons, ...r.flags].map((x) => <div key={x} className="mt-0.5 text-[var(--color-ink-500)]">{x}</div>)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        );
      })}
    </div>
  );
}
