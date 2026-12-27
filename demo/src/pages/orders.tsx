import { useState } from "react";
import { ArrowRightLeft, Package } from "lucide-react";
import { Button, cn, EmptyState, SectionHeader, StatusPill } from "@agent-vali/ui";
import { useI18n, type Bi } from "../i18n";
import { href } from "../router";
import { DEMO_TODAY, STAGE_LABEL, useDeals, type Deal, type Stage } from "../data/deals";
import { deliverySummary } from "../data/agent-calc";
import { useFmt } from "../components/deals/kit";
import { MoveDialog } from "../components/deals/move-dialog";

type Tab = "to_place" | "waiting" | "transit" | "late" | "delivered";

const TABS: Array<{ id: Tab; label: Bi; empty: Bi; stage?: Stage }> = [
  { id: "to_place", label: { en: "To place", ro: "De plasat" }, empty: { en: "No opportunity in “Order confirmed”.", ro: "Nicio oportunitate în „Comandă confirmată”." }, stage: "Comandă confirmată" },
  { id: "waiting", label: { en: "Placed", ro: "Plasate" }, empty: { en: "No opportunity in “Supplier order”.", ro: "Nicio oportunitate în „Comandă furnizor”." }, stage: "Comandă furnizor" },
  { id: "transit", label: { en: "Being delivered", ro: "În livrare" }, empty: { en: "No opportunity in “Received from supplier”.", ro: "Nicio oportunitate în „Recepționat furnizor”." }, stage: "Recepționat furnizor" },
  { id: "late", label: { en: "Late", ro: "Întârziate" }, empty: { en: "No order past its promised delivery date.", ro: "Nicio comandă trecută de data de livrare promisă." } },
  { id: "delivered", label: { en: "Delivered", ro: "Livrate" }, empty: { en: "No opportunity in “Delivered”.", ro: "Nicio oportunitate în „Livrat”." }, stage: "Livrat" },
];

const rowsFor = (deals: Deal[], tab: (typeof TABS)[number]) =>
  tab.id === "late" ? deals.filter((d) => deliverySummary(d).late.length > 0) : deals.filter((d) => d.stage === tab.stage);

/** Mirrors the real app/(app)/comenzi/page.tsx + components/deals/orders-view.tsx. */
export function OrdersPage() {
  const { t } = useI18n();
  return (
    <>
      <SectionHeader
        title={t({ en: "Orders", ro: "Comenzi" })}
        meta={t({
          en: "The opportunities in the order stages, by their stage in Opportunities: to place, placed, being delivered, late, delivered.",
          ro: "Oportunitățile din etapele de comandă, după etapa lor din Oportunități: de plasat, plasate, în livrare, întârziate, livrate.",
        })}
      />
      <OrdersView />
    </>
  );
}

function OrdersView() {
  const f = useFmt();
  const { t } = f;
  const deals = useDeals();
  const [tab, setTab] = useState<Tab>("to_place");
  const [moving, setMoving] = useState<Deal | null>(null);
  const current = TABS.find((x) => x.id === tab)!;
  const rows = rowsFor(deals, current);
  // Plasate: the deal's delivery day is the date that matters; elsewhere the supplier's promise comes first.
  const estimateFirst = tab === "waiting";

  return (
    <>
      <div role="tablist" aria-label={t({ en: "Order state", ro: "Starea comenzilor" })} className="flex gap-1 overflow-x-auto border-b border-[var(--color-ink-100)]">
        {TABS.map((x) => {
          const n = rowsFor(deals, x).length;
          return (
            <button
              key={x.id}
              id={`otab-${x.id}`}
              role="tab"
              aria-selected={tab === x.id}
              aria-controls="orders-panel"
              onClick={() => setTab(x.id)}
              className={cn(
                "-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
                tab === x.id ? "border-[var(--color-brand-500)] text-[var(--color-brand-700)]" : "border-transparent text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]",
              )}
            >
              {t(x.label)}
              {n > 0 && <span className={cn("ml-1.5 font-mono text-xs", x.id === "late" ? "text-[var(--color-danger)]" : "text-[var(--color-ink-500)]")}>{n}</span>}
            </button>
          );
        })}
      </div>

      <div id="orders-panel" role="tabpanel" aria-labelledby={`otab-${tab}`} className="pt-4">
        {!rows.length ? (
          <EmptyState icon={Package} title={t({ en: "Nothing here", ro: "Nimic aici" })} description={t(current.empty)} />
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)]">
            <table className="w-full min-w-[920px] text-sm">
              <thead>
                <tr className="border-b border-[var(--color-ink-100)] text-left text-xs text-[var(--color-ink-500)]">
                  <th scope="col" className="px-4 py-2 font-medium">{t({ en: "Client / Opportunity", ro: "Client / Oportunitate" })}</th>
                  <th scope="col" className="px-4 py-2 font-medium">{t({ en: "Stage", ro: "Etapă" })}</th>
                  <th scope="col" className="px-4 py-2 font-medium">{t({ en: "In stage since", ro: "În etapă din" })}</th>
                  <th scope="col" className="px-4 py-2 font-medium">{t({ en: "Suppliers", ro: "Furnizori" })}</th>
                  <th scope="col" className="px-4 py-2 font-medium">{estimateFirst ? t({ en: "Delivery due", ro: "Termen livrare" }) : t({ en: "Delivery", ro: "Livrare" })}</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">{t({ en: "Value", ro: "Valoare" })}</th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    <span className="sr-only">{t({ en: "Actions", ro: "Acțiuni" })}</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-ink-100)]">
                {rows.map((d) => {
                  const s = deliverySummary(d);
                  const late = s.late.length > 0;
                  const orderNos = d.orders.map((o) => o.orderNo).filter(Boolean);
                  const promised = s.last.day ? f.day(s.last.day) : null;
                  const estimated = d.estimatedDelivery ? f.day(d.estimatedDelivery) : "–";
                  const estimatedLate = !!d.estimatedDelivery && d.estimatedDelivery < DEMO_TODAY && d.stage !== "Livrat";
                  return (
                    <tr key={d.id}>
                      <td className="px-4 py-2">
                        <a href={href.deal(d.id, "comenzi")} className="font-medium text-[var(--color-brand-700)] hover:underline">
                          {d.client ?? d.name}
                        </a>
                        {d.client && <p className="text-xs text-[var(--color-ink-500)]">{d.name}</p>}
                      </td>
                      <td className="px-4 py-2">
                        <StatusPill tone={late ? "danger" : d.stage === "Comandă confirmată" || d.stage === "Comandă furnizor" ? "warn" : "ok"}>
                          {late ? t({ en: "Late", ro: "Întârziată" }) : t(STAGE_LABEL[d.stage])}
                        </StatusPill>
                      </td>
                      <td className="px-4 py-2 text-[var(--color-ink-700)]">{f.day(d.stageEntered)}</td>
                      <td className="px-4 py-2 text-[var(--color-ink-700)]">
                        {s.suppliers.length ? (
                          <>
                            {s.suppliers.join(", ")}
                            {orderNos.length > 0 && <p className="font-mono text-xs text-[var(--color-ink-500)]">{t({ en: "no.", ro: "nr." })} {orderNos.join(", ")}</p>}
                            {late && <p className="text-xs text-[var(--color-danger)]">{t({ en: "Late: ", ro: "Întârziate: " })}{s.lateSuppliers.join(", ")}</p>}
                          </>
                        ) : (
                          <span className="text-[var(--color-ink-500)]">{t({ en: "no orders in the app", ro: "fără comenzi în aplicație" })}</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-[var(--color-ink-700)]">
                        {estimateFirst ? (
                          <>
                            <span className={estimatedLate ? "font-medium text-[var(--color-danger)]" : "font-medium text-[var(--color-ink-900)]"}>{estimated}</span>
                            {promised && <p className="text-xs text-[var(--color-ink-500)]">{t({ en: "promised by the supplier: ", ro: "promis de furnizor: " })}{promised}</p>}
                          </>
                        ) : (
                          <>
                            {promised && <p>{promised}</p>}
                            <div className="inline-flex items-center gap-1 text-xs text-[var(--color-ink-500)]">
                              {t({ en: "Delivery due:", ro: "Termen livrare:" })}
                              <span className={estimatedLate ? "font-medium text-[var(--color-danger)]" : "font-medium text-[var(--color-ink-900)]"}>{estimated}</span>
                            </div>
                          </>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right text-[var(--color-ink-900)]">{d.amount !== null ? f.cur(d.amount) : "–"}</td>
                      <td className="px-2 py-2 text-right">
                        <Button size="sm" variant="ghost" onClick={() => setMoving(d)} aria-label={t({ en: `Move “${d.client ?? d.name}” to another stage`, ro: `Mută „${d.client ?? d.name}” în altă etapă` })}>
                          <ArrowRightLeft className="size-4" aria-hidden />
                          {t({ en: "Move", ro: "Mută" })}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {moving && <MoveDialog deal={moving} onClose={() => setMoving(null)} />}
    </>
  );
}
