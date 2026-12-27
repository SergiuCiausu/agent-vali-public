import { useState } from "react";
import { ArrowRightLeft, Truck } from "lucide-react";
import { Button, CardGrid, EmptyState, SectionHeader, StatusPill } from "@agent-vali/ui";
import { useI18n } from "../i18n";
import { href } from "../router";
import { DEMO_TODAY, STAGE_LABEL, useDeals, type Deal } from "../data/deals";
import { deliverySummary } from "../data/agent-calc";
import { useFmt } from "../components/deals/kit";
import { MoveDialog } from "../components/deals/move-dialog";

/** Mirrors the real app/(app)/livrari/page.tsx + components/deals/deliveries-view.tsx. */
export function DeliveriesPage() {
  const { t } = useI18n();
  return (
    <>
      <SectionHeader
        title={t({ en: "Deliveries", ro: "Livrări" })}
        meta={t({
          en: "The opportunities in “Supplier order” and “Received from supplier”: late ones first, then by the day the last piece arrives.",
          ro: "Oportunitățile din „Comandă furnizor” și „Recepționat furnizor”: întârzierile primele, apoi după ziua în care sosește ultima piesă.",
        })}
      />
      <DeliveriesView />
    </>
  );
}

function DeliveriesView() {
  const f = useFmt();
  const { t } = f;
  const deals = useDeals();
  const [moving, setMoving] = useState<Deal | null>(null);
  const rows = deals
    .filter((d) => d.stage === "Comandă furnizor" || d.stage === "Recepționat furnizor")
    .map((d) => {
      const s = deliverySummary(d);
      const estimatedLate = !!d.estimatedDelivery && d.estimatedDelivery < DEMO_TODAY;
      return { d, s, estimatedLate };
    })
    // Late first, then by the last piece, then by the delivery day, then the deal waiting longest.
    .sort(
      (a, b) =>
        +(b.s.late.length > 0 || b.estimatedLate) - +(a.s.late.length > 0 || a.estimatedLate) ||
        (a.s.last.day ?? "9999").localeCompare(b.s.last.day ?? "9999") ||
        (a.d.estimatedDelivery ?? "9999").localeCompare(b.d.estimatedDelivery ?? "9999") ||
        a.d.stageEntered.localeCompare(b.d.stageEntered),
    );

  if (!rows.length) {
    return (
      <EmptyState
        icon={Truck}
        title={t({ en: "No delivery under way", ro: "Nicio livrare în curs" })}
        description={t({
          en: "No opportunity in “Supplier order” or “Received from supplier”. When they get there, you see here when the goods arrive, late ones first.",
          ro: "Nicio oportunitate în „Comandă furnizor” sau „Recepționat furnizor”. Când ajung acolo, aici vezi când sosește marfa, cu întârzierile primele.",
        })}
      />
    );
  }
  return (
    <>
      <CardGrid look="cards">
        {rows.map(({ d, s, estimatedLate }) => (
          <li key={d.id}>
            <div className="flex h-full flex-col justify-between gap-3 p-4 @xl:flex-row @xl:items-center">
              <div className="min-w-0">
                <a href={href.deal(d.id, "comenzi")} title={d.client ?? d.name} className="line-clamp-2 font-medium break-words text-[var(--color-brand-700)] hover:underline">
                  {d.client ?? d.name}
                </a>
                <p className="text-sm break-words text-[var(--color-ink-500)] @xl:line-clamp-2">
                  {[
                    d.name,
                    t(STAGE_LABEL[d.stage]),
                    s.orders
                      ? t({ en: `${s.delivered}/${s.orders} orders delivered · cost ${f.cur(s.costRon)}`, ro: `${s.delivered}/${s.orders} comenzi livrate · cost ${f.cur(s.costRon)}` })
                      : t({ en: "no orders in the app", ro: "fără comenzi în aplicație" }),
                    d.amount !== null ? t({ en: `value ${f.cur(d.amount)}`, ro: `valoare ${f.cur(d.amount)}` }) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {s.late.length > 0 && <p className="text-sm text-[var(--color-danger)]">{t({ en: "Late: ", ro: "Întârziate: " })}{s.lateSuppliers.join(", ")}</p>}
                {estimatedLate && <p className="text-sm text-[var(--color-danger)]">{t({ en: "The delivery due date has passed.", ro: "Termenul de livrare a trecut." })}</p>}
              </div>
              <div className="flex flex-col items-start gap-2 @xl:shrink-0 @xl:flex-row @xl:items-center">
                {(s.late.length > 0 || estimatedLate) && <StatusPill tone="danger">{t({ en: "Late", ro: "Întârziată" })}</StatusPill>}
                <span className="flex max-w-full flex-col text-sm text-[var(--color-ink-700)] @xl:items-end">
                  <span className="inline-flex flex-wrap items-center gap-x-1">
                    {t({ en: "Delivery due:", ro: "Termen livrare:" })}
                    <span className={estimatedLate ? "font-medium text-[var(--color-danger)]" : "font-medium text-[var(--color-ink-900)]"}>{d.estimatedDelivery ? f.day(d.estimatedDelivery) : "–"}</span>
                  </span>
                  {s.orders ? (
                    <span>
                      {t({ en: "Last piece: ", ro: "Ultima piesă: " })}
                      <span className="font-medium text-[var(--color-ink-900)]">{s.last.day ? f.day(s.last.day) : "–"}</span>
                    </span>
                  ) : (
                    <span>
                      {t({ en: "In stage since ", ro: "În etapă din " })}
                      <span className="font-medium text-[var(--color-ink-900)]">{f.day(d.stageEntered)}</span>
                    </span>
                  )}
                </span>
                <span className="-ml-3 @xl:ml-0">
                  <Button size="sm" variant="ghost" onClick={() => setMoving(d)} aria-label={t({ en: `Move “${d.client ?? d.name}” to another stage`, ro: `Mută „${d.client ?? d.name}” în altă etapă` })}>
                    <ArrowRightLeft className="size-4" aria-hidden />
                    {t({ en: "Move", ro: "Mută" })}
                  </Button>
                </span>
              </div>
            </div>
          </li>
        ))}
      </CardGrid>
      {moving && <MoveDialog deal={moving} onClose={() => setMoving(null)} />}
    </>
  );
}
