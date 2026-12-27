import { createContext, useContext, useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight, Mail, Phone } from "lucide-react";
import { CardGrid, cn, StageLabel, StatusPill } from "@agent-vali/ui";
import { CardActionsContext } from "./actions";
import type { DealCard, DealDetail, Lead, RangeData, TodoRow } from "./data";

/**
 * Where card links go: the web app, in this tab (web) or a new one (extension).
 * `onDeal`: the chat picks the opportunity instead of opening its page; every
 * card's link to a deal becomes an "Alege" button. `focusId`: the one picked.
 */
export const LinkContext = createContext<{ appUrl: string; newTab: boolean; onDeal?: (dealId: string, label: string) => void; focusId?: string | null }>({
  appUrl: "",
  newTab: false,
});

const DEAL_PATH = /^\/deals\/([^/?#]+)$/;

/**
 * A link into the app. In the chat (LinkContext.onDeal) a deal link picks the
 * deal instead: `dealLabel` names it on the chip (the server renames it right after).
 */
export function AppLink({ path, className, children, label, dealLabel }: { path: string; className?: string; children: ReactNode; label?: string; dealLabel?: string }) {
  const { appUrl, newTab, onDeal, focusId } = useContext(LinkContext);
  const dealId = onDeal ? DEAL_PATH.exec(path)?.[1] : undefined;
  if (onDeal && dealId) {
    const picked = focusId === dealId;
    return (
      <button
        type="button"
        aria-label={label ? `Alege: ${label}` : undefined}
        aria-pressed={picked}
        title={picked ? "Oportunitatea aleasă" : "Alege această oportunitate"}
        // Rows (flex, not inline-flex) fill their line like the link did.
        className={cn("cursor-pointer text-left", className, /(^|\s)flex(\s|$)/.test(className ?? "") && "w-full", picked && "bg-[var(--color-brand-50)]")}
        onClick={(e) => onDeal(dealId, dealLabel ?? (e.currentTarget.textContent?.trim() || "oportunitatea"))}
      >
        {children}
      </button>
    );
  }
  return (
    <a
      href={`${appUrl}${path}`}
      aria-label={label}
      className={className}
      {...(newTab ? { target: "_blank", rel: "noreferrer" } : {})}
    >
      {children}
    </a>
  );
}

/** "Alege" on a deal row, only in the chat; "Aleasă" once picked. */
export function PickHint({ dealId }: { dealId: string }) {
  const { onDeal, focusId } = useContext(LinkContext);
  if (!onDeal) return null;
  const picked = focusId === dealId;
  return (
    <span
      className={cn(
        "shrink-0 rounded-[var(--radius-pill)] border px-2 py-0.5 text-[11px] font-medium",
        picked ? "border-transparent bg-[var(--color-brand-500)] text-white" : "border-[var(--color-brand-200)] text-[var(--color-brand-700)]",
      )}
    >
      {picked ? "Aleasă" : "Alege"}
    </span>
  );
}

export function CardFrame({ title, meta, action, children }: { title: string; meta?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-clip rounded-[var(--radius-lg)] border border-[var(--color-ink-100)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)]">
      <header className="flex items-center justify-between gap-2 border-b border-[var(--color-ink-100)] px-3 py-2">
        <h3 title={title} className="min-w-0 truncate text-xs font-semibold text-[var(--color-ink-900)]">
          {title} {meta !== undefined && <span className="font-mono font-normal text-[var(--color-ink-500)]">{meta}</span>}
        </h3>
        {action}
      </header>
      {children}
    </section>
  );
}

/** What the card is about first, then the rest. Nothing matched (an old id): everything is the rest. */
export function splitFocus<T>(list: T[], focus: string[] | undefined, is: (x: T, id: string) => boolean): { first: T[]; rest: T[] } {
  const first = focus?.length ? list.filter((x) => focus.some((id) => is(x, id))) : [];
  return { first, rest: list.filter((x) => !first.includes(x)) };
}

/** The part of a card nobody asked about, one click away. */
export function Folded({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group/fold border-t border-[var(--color-ink-100)]">
      <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-xs font-medium text-[var(--color-ink-700)] hover:bg-[var(--color-ink-50)] [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 shrink-0 transition-transform group-open/fold:rotate-90 motion-reduce:transition-none" aria-hidden />
        {label}
      </summary>
      {children}
    </details>
  );
}

/** "Deschide" on a deal card: the page outside the chat, "Alege" / "Aleasă" in it. */
export function DealOpen({ id, label }: { id: string; label: string }) {
  const { onDeal } = useContext(LinkContext);
  return (
    <AppLink path={`/deals/${id}`} dealLabel={label} className={linkAction}>
      {onDeal ? <PickHint dealId={id} /> : <>Deschide <ArrowUpRight className="size-3" aria-hidden /></>}
    </AppLink>
  );
}

export const linkAction = "inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--color-brand-700)] hover:underline";

function TodoLine({ t }: { t: TodoRow }) {
  const { setTodoDone } = useContext(CardActionsContext);
  const [done, setDone] = useState(t.status === "done");
  const [problem, setProblem] = useState<string | null>(null);

  async function tick(next: boolean) {
    setDone(next);
    setProblem(null);
    try {
      await setTodoDone!(t.id, next);
    } catch (err) {
      setDone(!next);
      setProblem(err instanceof Error ? err.message : "Nu a mers.");
    }
  }

  const title = <span className={cn("min-w-0 text-sm break-words text-[var(--color-ink-900)]", done && "text-[var(--color-ink-500)] line-through")}>{t.title}</span>;
  return (
    <li className="flex flex-col gap-0.5 px-3 py-2">
      {setTodoDone && t.status !== "skipped" ? (
        <label className="flex cursor-pointer items-start gap-2">
          <input type="checkbox" checked={done} onChange={(e) => void tick(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand-500)]" />
          {title}
        </label>
      ) : (
        title
      )}
      {problem && <span role="alert" className="text-xs text-[var(--color-danger)]">{problem}</span>}
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-ink-500)]">
        <span className={cn("font-mono", t.overdueDays > 0 && "text-[var(--color-danger)]")}>
          {t.overdueDays > 0 ? `restantă ${t.overdueDays} ${t.overdueDays === 1 ? "zi" : "zile"}` : t.dueText}
          {t.dueTime ? ` · ${t.dueTime}` : ""}
        </span>
        {t.dealId && t.dealName && (
          <AppLink path={`/deals/${t.dealId}`} dealLabel={t.client ? `${t.dealName} – ${t.client}` : t.dealName} className={cn(linkAction, "max-w-full min-w-0 shrink")}>
            <span className="truncate">{t.client ?? t.dealName}</span>
            <ArrowUpRight className="size-3 shrink-0" aria-hidden />
          </AppLink>
        )}
      </span>
    </li>
  );
}

/** A to-do's line remounts when its status changes (live data), so the checkbox follows. */
export function TodoList({ items }: { items: TodoRow[] }) {
  return <CardGrid look="cells">{items.map((t) => <TodoLine key={`${t.id}:${t.status}`} t={t} />)}</CardGrid>;
}

/** listTodos: the days that have to-dos, in order. */
export function RangeCard({ data }: { data: RangeData }) {
  const byDay = data.days
    .map((d) => ({ ...d, items: data.todos.filter((t) => t.dueDate === d.day) }))
    .filter((d) => d.items.length > 0);
  return (
    <CardFrame title={data.title} meta={data.todos.length} action={<AppLink path={`/calendar?v=week&d=${data.days[0]?.day ?? ""}`} className={linkAction}>Calendar</AppLink>}>
      {byDay.length === 0 ? (
        <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">Nicio sarcină în perioada asta.</p>
      ) : (
        byDay.map((d) => (
          <div key={d.day}>
            <p className={cn("px-3 pt-2 text-xs font-semibold", d.isToday ? "text-[var(--color-brand-700)]" : "text-[var(--color-ink-900)]")}>
              {d.label}
              {d.holiday ? <span className="font-normal text-[var(--color-danger)]"> · {d.holiday}</span> : null}
            </p>
            <TodoList items={d.items} />
          </div>
        ))
      )}
    </CardFrame>
  );
}

export function DealRow({ d }: { d: DealCard }) {
  return (
    <li>
      <AppLink path={`/deals/${d.id}`} dealLabel={d.client ? `${d.name} – ${d.client}` : d.name} className="flex h-full w-full flex-col gap-1 px-3 py-2 hover:bg-[var(--color-ink-50)]">
        <span className="flex items-baseline justify-between gap-2">
          <span title={d.client ?? d.name} className="line-clamp-2 min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)]">{d.client ?? d.name}</span>
          <span className="flex shrink-0 items-baseline gap-2">
            {/* In a narrow column the amount goes below, so the name keeps its room. */}
            {d.amountText && <span className="hidden font-mono text-xs text-[var(--color-ink-700)] @sm:inline">{d.amountText}</span>}
            <PickHint dealId={d.id} />
          </span>
        </span>
        {d.client && <span className="truncate text-xs text-[var(--color-ink-500)]">{d.name}</span>}
        <span className="flex flex-wrap items-center gap-1.5">
          <StageLabel name={d.stage} position={d.position ?? undefined} total={d.total ?? undefined} />
          <StatusPill tone={d.status.tone}>{d.status.label}</StatusPill>
          {d.itemCount === 0 && d.stage === "Nevoi identificate" && <StatusPill tone="warn">Fără piese identificate</StatusPill>}
          {!!d.itemCount && <span className="text-xs text-[var(--color-ink-500)]">{d.itemsText}</span>}
          {d.amountText && <span className="font-mono text-xs text-[var(--color-ink-700)] @sm:hidden">{d.amountText}</span>}
        </span>
      </AppLink>
    </li>
  );
}

/** findDeals */
export function DealsCard({ data }: { data: { total: number; deals: DealCard[] } }) {
  return (
    <CardFrame title="Oportunități" meta={data.total > data.deals.length ? `${data.deals.length} din ${data.total}` : data.total} action={<AppLink path="/deals" className={linkAction}>Toate</AppLink>}>
      {data.deals.length === 0 ? (
        <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">Nicio oportunitate găsită.</p>
      ) : (
        <CardGrid look="cells">{data.deals.map((d) => <DealRow key={d.id} d={d} />)}</CardGrid>
      )}
    </CardFrame>
  );
}

/** getDeal */
export function DealSummary({ d }: { d: DealDetail }) {
  const done = d.steps.filter((s) => s.state === "done").length + (d.steps.some((s) => s.state === "current") ? 1 : 0);
  return (
    <CardFrame title={d.client ?? d.name} action={<DealOpen id={d.id} label={d.client ? `${d.name} – ${d.client}` : d.name} />}>
      <div className="flex flex-col gap-2 px-3 py-2">
        {d.client && <p className="text-xs text-[var(--color-ink-500)]">{d.name}</p>}
        <div className="flex flex-wrap items-center gap-1.5">
          <StageLabel name={d.stage} position={d.position ?? undefined} total={d.total ?? undefined} />
          <StatusPill tone={d.status.tone}>{d.status.label}</StatusPill>
        </div>
        {!d.lost && (
          <div className="flex gap-0.5" aria-label={`Pasul ${done} din ${d.steps.length}`}>
            {d.steps.map((s) => (
              <span
                key={s.name}
                title={s.name}
                className={cn(
                  "h-1.5 flex-1 rounded-full",
                  s.state === "done" ? "bg-[var(--color-brand-500)]" : s.state === "current" ? "bg-[var(--color-brand-300)]" : "bg-[var(--color-ink-200)]",
                )}
              />
            ))}
          </div>
        )}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
          {d.amountText && (<><dt className="text-[var(--color-ink-500)]">Sumă</dt><dd className="font-mono text-[var(--color-ink-900)]">{d.amountText}</dd></>)}
          {d.contact && (<><dt className="text-[var(--color-ink-500)]">Contact</dt><dd className="text-[var(--color-ink-900)]">{d.contact}</dd></>)}
          <dt className="text-[var(--color-ink-500)]">În etapă din</dt>
          <dd className="font-mono text-[var(--color-ink-900)]">{d.stageEnteredText}</dd>
          {d.closingDateText && (<><dt className="text-[var(--color-ink-500)]">Închidere</dt><dd className="font-mono text-[var(--color-ink-900)]">{d.closingDateText}</dd></>)}
        </dl>
        {d.needText && <p className="line-clamp-4 whitespace-pre-line rounded-[var(--radius-sm)] bg-[var(--color-ink-50)] px-2 py-1.5 text-xs text-[var(--color-ink-700)]">{d.needText}</p>}
      </div>
    </CardFrame>
  );
}

export function LeadRow({ l }: { l: Lead }) {
  return (
    <li className="flex flex-col gap-0.5 px-3 py-2">
      <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <span className="flex min-w-0 max-w-full items-baseline gap-2">
          <AppLink path={`/leads/${l.id}`} className="line-clamp-2 min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)] hover:text-[var(--color-brand-700)] hover:underline">
            {l.name}
          </AppLink>
        </span>
        {l.status && <StatusPill>{l.status}</StatusPill>}
      </span>
      {l.company && <span className="truncate text-xs text-[var(--color-ink-700)]">{l.company}</span>}
      <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--color-ink-500)]">
        {l.email && (
          <a href={`mailto:${l.email}`} className="inline-flex max-w-full min-w-0 items-center gap-1 hover:text-[var(--color-brand-700)]">
            <Mail className="size-3 shrink-0" aria-hidden />
            <span title={l.email} className="truncate">{l.email}</span>
          </a>
        )}
        {l.phone && (
          <a href={`tel:${l.phone}`} className="inline-flex items-center gap-1 font-mono hover:text-[var(--color-brand-700)]">
            <Phone className="size-3" aria-hidden />
            {l.phone}
          </a>
        )}
        <span>{l.owner}</span>
      </span>
      {l.description && <p className="mt-1 line-clamp-4 whitespace-pre-line text-xs text-[var(--color-ink-700)]">{l.description}</p>}
    </li>
  );
}

/** searchLeads */
export function LeadsCard({ data }: { data: { leads: Lead[]; more: boolean } }) {
  return (
    <CardFrame title="Lead-uri" meta={data.more ? `${data.leads.length}+` : data.leads.length} action={<AppLink path="/leads" className={linkAction}>Toate</AppLink>}>
      {data.leads.length === 0 ? (
        <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">Niciun lead găsit.</p>
      ) : (
        <CardGrid look="cells">{data.leads.map((l) => <LeadRow key={l.id} l={l} />)}</CardGrid>
      )}
    </CardFrame>
  );
}

/** getLead */
export function LeadCard({ l }: { l: Lead }) {
  return (
    <CardFrame title="Lead" meta={l.modifiedText ?? undefined}>
      <ul>
        <LeadRow l={l} />
      </ul>
    </CardFrame>
  );
}
