import { useState } from "react";
import { ArrowRightLeft, Check, KanbanSquare } from "lucide-react";
import { Button, cn, EmptyState, SectionHeader, StatusPill } from "@agent-vali/ui";
import { useI18n, type Bi } from "../i18n";
import { href } from "../router";
import { LOST_STAGE, PIPELINE, STAGE_LABEL, STATUS, stageIndex, useDeal, type Deal } from "../data/deals";
import { ItemProgress, StageTag, useFmt } from "../components/deals/kit";
import { MoveDialog } from "../components/deals/move-dialog";
import { NeedPanel } from "../components/deals/need-panel";
import { QuotesPanel } from "../components/deals/quotes-panel";
import { OfferPanel } from "../components/deals/offer-panel";
import { ClientPanel } from "../components/deals/client-panel";
import { OrdersPanel } from "../components/deals/orders-panel";
import { CoreNote } from "./quotes";

type Tab = "acum" | "comenzi" | "istoric";

const TABS: Array<{ id: Tab; label: Bi }> = [
  { id: "acum", label: { en: "Now", ro: "Acum" } },
  { id: "comenzi", label: { en: "Orders", ro: "Comenzi" } },
  { id: "istoric", label: { en: "History", ro: "Istoric" } },
];

/** Mirrors the real app/(app)/deals/[id]/page.tsx + components/deals/deal-detail.tsx. */
export function DealPage({ id, tab: rawTab }: { id: string; tab: string }) {
  const { t } = useI18n();
  const deal = useDeal(id);
  const [moving, setMoving] = useState(false);
  const tab: Tab = TABS.some((x) => x.id === rawTab) ? (rawTab as Tab) : "acum";
  const back = (
    <a href={href.deals} className="hover:text-[var(--color-brand-600)]">
      ← {t({ en: "Opportunities", ro: "Oportunități" })}
    </a>
  );

  if (!deal) {
    return (
      <>
        <SectionHeader eyebrow={back} title={t({ en: "Opportunity", ro: "Oportunitate" })} />
        <EmptyState icon={KanbanSquare} title={t({ en: "No such opportunity", ro: "Nu există oportunitatea" })} description={t({ en: "It isn't in this demo's data.", ro: "Nu e în datele acestui demo." })} />
      </>
    );
  }

  const shared = !!deal.owner;
  const tabs = shared ? TABS.filter((x) => x.id !== "comenzi") : TABS;
  const status = STATUS[deal.status];
  return (
    <>
      <SectionHeader
        eyebrow={back}
        title={deal.name}
        meta={
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[var(--color-ink-900)]">{deal.client ?? t({ en: "No client", ro: "Fără client" })}</span>
            <StageTag stage={deal.stage} />
            {!shared && <StatusPill tone={status.tone}>{t(status.label)}</StatusPill>}
          </span>
        }
        actions={
          !shared && (
            <Button size="sm" onClick={() => setMoving(true)}>
              <ArrowRightLeft className="size-4" aria-hidden />
              {t({ en: "Move to…", ro: "Mută în…" })}
            </Button>
          )
        }
      />

      {shared && (
        <p role="status" className="mb-4 rounded-[var(--radius-md)] bg-[var(--color-brand-50)] px-4 py-3 text-sm text-[var(--color-ink-900)]">
          {t({ en: "Owner: ", ro: "Proprietar: " })}
          <strong>{deal.owner}</strong>
          {t({ en: ". You see it because it's a new need; only its owner works on it.", ro: ". O vezi pentru că e o nevoie nouă; doar proprietarul lucrează pe ea." })}
        </p>
      )}

      <Stepper deal={deal} />
      <KeyFacts deal={deal} />
      {!shared && <ItemProgress deal={deal} className="mt-4 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-sm)]" />}

      <div role="tablist" aria-label={t({ en: "Sections", ro: "Secțiuni" })} className="mt-6 flex gap-1 overflow-x-auto border-b border-[var(--color-ink-200)]">
        {tabs.map((x) => (
          <a
            key={x.id}
            id={`tab-${x.id}`}
            href={href.deal(deal.id, x.id)}
            role="tab"
            aria-selected={tab === x.id}
            aria-controls={`panel-${x.id}`}
            className={cn(
              "-mb-px inline-flex h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium transition-colors",
              tab === x.id ? "border-[var(--color-brand-500)] text-[var(--color-brand-700)]" : "border-transparent text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]",
            )}
          >
            {t(x.label)}
          </a>
        ))}
      </div>

      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="pt-5">
        {tab === "acum" && (
          <div className="flex flex-col gap-4">
            <NowPanel deal={deal} />
            {!shared && (
              <>
                <OrdersPanel deal={deal} />
                <ClientPanel deal={deal} />
                <OfferPanel deal={deal} />
                <QuotesPanel deal={deal} />
                <NeedPanel deal={deal} />
              </>
            )}
          </div>
        )}
        {tab === "comenzi" && !shared && <OrdersPanel deal={deal} always />}
        {tab === "istoric" && <HistoryPanel deal={deal} />}
        <div className="mt-6">
          <CoreNote files="compare_quotes.ts · rank_quotes.ts · offer_math.ts · offer_doc.ts · offer_text.ts · order_rules.ts · delivery_rules.ts · item_progress.ts · working_days.ts" />
        </div>
      </div>
      {moving && <MoveDialog deal={deal} onClose={() => setMoving(false)} />}
    </>
  );
}

function Stepper({ deal }: { deal: Deal }) {
  const { t } = useI18n();
  const lost = deal.stage === LOST_STAGE;
  // A lost offer stopped after "Ofertă trimisă".
  const at = lost ? PIPELINE.indexOf("Ofertă trimisă") : stageIndex(deal.stage);
  return (
    <div className="-mx-4 overflow-x-auto px-4 md:-mx-8 md:px-8">
      <ol className="flex min-w-max items-center gap-1" aria-label={t({ en: "The opportunity's stages", ro: "Etapele oportunității" })}>
        {PIPELINE.map((s, i) => {
          const state = i < at || (lost && i === at) ? "done" : i === at ? "current" : "todo";
          return (
            <li key={s} className="flex items-center gap-1" aria-current={state === "current" ? "step" : undefined}>
              <span
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-sm)] border px-2.5 text-xs font-medium",
                  state === "current" && "border-[var(--color-brand-500)] bg-[var(--color-brand-50)] text-[var(--color-brand-700)]",
                  state === "done" && "border-[var(--color-ink-200)] bg-[var(--color-surface)] text-[var(--color-ink-900)]",
                  state === "todo" && "border-[var(--color-ink-200)] bg-[var(--color-ink-50)] text-[var(--color-ink-500)]",
                )}
              >
                {state === "done" && <Check className="size-3.5 text-[var(--color-ok)]" aria-label={t({ en: "done", ro: "făcut" })} />}
                <span className="font-mono">{i + 1}</span>
                {t(STAGE_LABEL[s])}
              </span>
              {i < PIPELINE.length - 1 && <span aria-hidden className="h-px w-3 bg-[var(--color-ink-300)]" />}
            </li>
          );
        })}
      </ol>
      {lost && <p className="mt-2 text-sm text-[var(--color-danger)]">{t({ en: "The offer was lost.", ro: "Oferta a fost pierdută." })}</p>}
    </div>
  );
}

/** The facts looked for most often, on top of every tab. */
function KeyFacts({ deal }: { deal: Deal }) {
  const f = useFmt();
  const { t } = f;
  const facts: Array<{ key: string; label: string; text: string | null; wide?: boolean }> = [
    { key: "client", label: t({ en: "Client", ro: "Client" }), text: deal.client },
    { key: "contact", label: t({ en: "Contact", ro: "Contact" }), text: deal.contact },
    { key: "amount", label: t({ en: "Value", ro: "Valoare" }), text: deal.amount !== null ? f.cur(deal.amount) : null },
    { key: "closing", label: t({ en: "Expected closing", ro: "Închidere estimată" }), text: deal.closingDate ? f.day(deal.closingDate) : null },
    ...(deal.address ? [{ key: "address", label: t({ en: "Delivery address", ro: "Adresa de livrare" }), text: deal.address, wide: true }] : []),
    ...(deal.estimatedDelivery ? [{ key: "delivery", label: t({ en: "Delivery due", ro: "Termen livrare" }), text: f.day(deal.estimatedDelivery) }] : []),
    ...(deal.nextStep ? [{ key: "next", label: t({ en: "Next step", ro: "Pasul următor" }), text: t(deal.nextStep), wide: true }] : []),
  ];
  return (
    <section aria-label={t({ en: "In short", ro: "Pe scurt" })} className="mt-4 rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-sm)]">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {facts.map((x) => (
          <div key={x.key} className={cn("min-w-0", x.wide && "col-span-2")}>
            <dt className="text-xs text-[var(--color-ink-500)]">{x.label}</dt>
            <dd className="flex min-h-9 items-center text-sm break-words text-[var(--color-ink-900)]">
              <span className="min-w-0 break-words whitespace-pre-line">{x.text ?? "—"}</span>
            </dd>
          </div>
        ))}
        <div className="min-w-0">
          <dt className="text-xs text-[var(--color-ink-500)]">{t({ en: "In stage since", ro: "În etapă din" })}</dt>
          <dd className="flex min-h-9 items-center text-sm text-[var(--color-ink-900)]">{f.day(deal.stageEntered)}</dd>
        </div>
      </dl>
    </section>
  );
}

function NowPanel({ deal }: { deal: Deal }) {
  const f = useFmt();
  const { t } = f;
  return (
    <section className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-sm)]">
      <h2 className="text-sm font-semibold text-[var(--color-ink-900)]">{t({ en: "The client's need", ro: "Nevoia clientului" })}</h2>
      {deal.need ? (
        <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--color-ink-900)]">{t(deal.need)}</p>
      ) : (
        <p className="mt-2 text-sm text-[var(--color-ink-500)]">{t({ en: "The need isn't written on this opportunity.", ro: "Nevoia nu e scrisă la această oportunitate." })}</p>
      )}
      <p className="mt-4 text-xs text-[var(--color-ink-500)]">
        {t({ en: "Updated: ", ro: "Actualizat: " })}
        <span className="font-mono text-[var(--color-ink-900)]">{f.at(deal.updatedAt)}</span>
      </p>
    </section>
  );
}

/** What happened on the opportunity, newest first. */
function HistoryPanel({ deal }: { deal: Deal }) {
  const f = useFmt();
  const { t } = f;
  const events = [...deal.events].reverse();
  if (events.length === 0) return <p className="text-sm text-[var(--color-ink-500)]">{t({ en: "Nothing recorded yet.", ro: "Nimic înregistrat încă." })}</p>;
  return (
    <section className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-5 shadow-[var(--shadow-sm)]">
      <ol className="flex flex-col gap-3">
        {events.map((e, i) => (
          <li key={`${e.at}-${i}`} className="flex flex-col gap-0.5 border-l-2 border-[var(--color-ink-200)] pl-3 sm:flex-row sm:items-baseline sm:gap-4">
            <span className="shrink-0 font-mono text-xs text-[var(--color-ink-900)] sm:w-40">{f.at(e.at)}</span>
            <span className="text-sm text-[var(--color-ink-900)]">
              {t(e.text)} <span className="text-[var(--color-ink-500)]">· {e.who}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
