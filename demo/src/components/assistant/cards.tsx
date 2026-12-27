import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowUpRight, CalendarCheck, CalendarDays } from "lucide-react";
import { CardGrid, cn, StageLabel, StatusPill } from "@agent-vali/ui";
import { useI18n, type Bi, type Lang } from "../../i18n";
import { href } from "../../router";
import { CardFrame, linkAction, BoardCard, PeopleCard, QueueCard, SpendCard, WeekCard, WhyCard, topHot } from "../../cards/cards";
import { ASSIST_TODAY, COMPARE, REQUESTS, SENT_DEALS, STAGE_TOTAL, TODOS, WORK, type CardKey, type TodoRow, type WorkRow } from "../../data/assistant";

/**
 * The chat cards of the real app (Azi, the week, opportunities, quote options, requests),
 * rebuilt for the demo on made-up data. Links go to the demo's own pages.
 */

const WEEKDAYS: Record<Lang, string[]> = {
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  ro: ["Dum", "Lun", "Mar", "Mie", "Joi", "Vin", "Sâm"],
};
const MONTHS: Record<Lang, string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ro: ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august", "septembrie", "octombrie", "noiembrie", "decembrie"],
};
const LONG_DAYS: Record<Lang, string[]> = {
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  ro: ["duminică", "luni", "marți", "miercuri", "joi", "vineri", "sâmbătă"],
};

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();
function dayLong(day: string, lang: Lang) {
  const d = new Date(`${day}T12:00:00Z`);
  const w = LONG_DAYS[lang][d.getUTCDay()]!;
  const m = MONTHS[lang][d.getUTCMonth()]!;
  return lang === "ro" ? `${w}, ${d.getUTCDate()} ${m}` : `${w}, ${m} ${d.getUTCDate()}`;
}

function TodoList({ items }: { items: TodoRow[] }) {
  return (
    <CardGrid look="cells">
      {items.map((x) => (
        <TodoLine key={x.id} t={x} />
      ))}
    </CardGrid>
  );
}

/** A to-do with its checkbox; ticking it only changes the demo's screen. */
function TodoLine({ t: row }: { t: TodoRow }) {
  const { t, lang } = useI18n();
  const [done, setDone] = useState(!!row.done);
  const due = row.overdueDays > 0 ? (lang === "ro" ? `restantă ${row.overdueDays} ${row.overdueDays === 1 ? "zi" : "zile"}` : `overdue ${row.overdueDays} ${row.overdueDays === 1 ? "day" : "days"}`) : dayLong(row.dueDate, lang);
  return (
    <li className="flex flex-col gap-0.5 px-3 py-2">
      <label className="flex cursor-pointer items-start gap-2">
        <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-[var(--color-brand-500)]" />
        <span className={cn("min-w-0 text-sm break-words text-[var(--color-ink-900)]", done && "text-[var(--color-ink-500)] line-through")}>{t(row.title)}</span>
      </label>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-ink-500)]">
        <span className={cn("font-mono", row.overdueDays > 0 && "text-[var(--color-danger)]")}>
          {due}
          {row.dueTime ? ` · ${row.dueTime}` : ""}
        </span>
        {row.client && (
          <a href={href.deals} className={cn(linkAction, "max-w-full min-w-0 shrink")}>
            <span className="truncate">{row.client}</span>
            <ArrowUpRight className="size-3 shrink-0" aria-hidden />
          </a>
        )}
      </span>
    </li>
  );
}

// Sticky offsets in the scrolling body: the tabs are h-11 (44px), the days 60px under them.
const STRIP = "sticky top-11 z-20 h-[60px]";
const UNDER_STRIP = "top-[104px]";
const UNDER_TABS = "top-11";

function Heading({ children, tone = "ink", top }: { children: ReactNode; tone?: "ink" | "danger" | "muted"; top: string }) {
  return (
    <p
      className={cn(
        "sticky z-10 border-b border-[var(--color-ink-100)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-semibold",
        top,
        tone === "danger" ? "text-[var(--color-danger)]" : tone === "muted" ? "text-[var(--color-ink-400)]" : "text-[var(--color-ink-900)]",
      )}
    >
      {children}
    </p>
  );
}

type TodayTab = "tasks" | "work";
const TABS: TodayTab[] = ["tasks", "work"];

/** getToday's card: two tabs, the to-dos of a day (today by default) and the opportunities that wait on the user. */
export function TodayCard() {
  const { t, lang } = useI18n();
  const id = useId();
  const [tab, setTab] = useState<TodayTab>("tasks");
  const [chosen, setChosen] = useState<string | null>(null);
  const tabRefs = useRef<Record<TodayTab, HTMLButtonElement | null>>({ tasks: null, work: null });
  const today = ASSIST_TODAY;
  const open = TODOS.filter((x) => !x.done);
  const overdue = open.filter((x) => x.dueDate < today);
  const todayItems = open.filter((x) => x.dueDate === today);
  const sel = chosen && chosen !== today ? chosen : null;
  const dayRows = sel ? TODOS.filter((x) => x.dueDate === sel) : [];
  const workCount = WORK.new.length + WORK.send.length + WORK.check.length + WORK.wait.length;
  const counts: Record<TodayTab, number> = { tasks: sel ? dayRows.length : overdue.length + todayItems.length, work: workCount };
  const labels: Record<TodayTab, Bi> = { tasks: { en: "Tasks", ro: "Sarcini" }, work: { en: "Opportunities", ro: "Oportunități" } };

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const next = tab === "tasks" ? "work" : "tasks";
    setTab(next);
    tabRefs.current[next]?.focus();
  }

  const action = (
    <span className="flex shrink-0 items-center gap-3">
      {tab === "tasks" && sel && (
        <button type="button" onClick={() => setChosen(null)} className={cn(linkAction, "cursor-pointer")}>
          {t({ en: "Back to today", ro: "Înapoi la azi" })}
        </button>
      )}
      <a href={href.dashboard} className={linkAction}>
        {t({ en: "Open", ro: "Deschide" })}
      </a>
    </span>
  );

  return (
    <CardFrame title={t({ en: "Today", ro: "Azi" })} meta={dayLong(sel ?? today, lang)} action={action}>
      <div className="max-h-[min(70vh,560px)] overflow-y-auto overscroll-contain">
        <div role="tablist" aria-label={t({ en: "Today", ro: "Azi" })} onKeyDown={onKey} className="sticky top-0 z-30 flex h-11 border-b border-[var(--color-ink-100)] bg-[var(--color-surface)]">
          {TABS.map((k) => (
            <button
              key={k}
              ref={(el) => {
                tabRefs.current[k] = el;
              }}
              type="button"
              role="tab"
              id={`${id}-${k}-tab`}
              aria-controls={`${id}-${k}`}
              aria-selected={tab === k}
              tabIndex={tab === k ? 0 : -1}
              onClick={() => setTab(k)}
              className={cn(
                "-mb-px flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1 border-b-2 px-2 text-xs font-semibold transition-colors motion-reduce:transition-none",
                tab === k ? "border-[var(--color-brand-500)] text-[var(--color-brand-700)]" : "border-transparent text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]",
              )}
            >
              {t(labels[k])} · <span className="font-mono">{counts[k]}</span>
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`${id}-tasks`} aria-labelledby={`${id}-tasks-tab`} hidden={tab !== "tasks"}>
          <div className={cn(STRIP, "border-b border-[var(--color-ink-100)] bg-[var(--color-surface)]")}>
            <DayStrip today={today} selected={sel ?? today} onPick={(day) => setChosen(day === today ? null : day)} />
          </div>
          {sel ? (
            dayRows.length ? (
              <section aria-label={dayLong(sel, lang)}>
                <Heading top={UNDER_STRIP}>
                  {dayLong(sel, lang)} · {dayRows.length}
                </Heading>
                <TodoList items={dayRows} />
              </section>
            ) : (
              <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">{t({ en: "No tasks on this day.", ro: "Nicio sarcină în ziua asta." })}</p>
            )
          ) : (
            <>
              {overdue.length > 0 && (
                <section aria-label={t({ en: "Overdue", ro: "Restante" })}>
                  <Heading tone="danger" top={UNDER_STRIP}>
                    {t({ en: "Overdue", ro: "Restante" })} · {overdue.length}
                  </Heading>
                  <TodoList items={overdue} />
                </section>
              )}
              {todayItems.length > 0 && (
                <section aria-label={t({ en: "Today", ro: "Azi" })}>
                  <Heading top={UNDER_STRIP}>
                    {t({ en: "Today", ro: "Azi" })} · {todayItems.length}
                  </Heading>
                  <TodoList items={todayItems} />
                </section>
              )}
            </>
          )}
          <p className="border-t border-[var(--color-ink-100)] px-3 py-2">
            <a href={href.dashboard} className={linkAction}>
              <CalendarDays className="size-3" aria-hidden /> {t({ en: "Open in the calendar", ro: "Deschide în calendar" })}
            </a>
          </p>
        </div>

        <div role="tabpanel" id={`${id}-work`} aria-labelledby={`${id}-work-tab`} hidden={tab !== "work"}>
          {workCount === 0 ? (
            <p className="flex items-center gap-2 px-3 py-3 text-sm text-[var(--color-ink-700)]">
              <CalendarCheck className="size-4 text-[var(--color-ok)]" aria-hidden />
              {t({ en: "No opportunity is waiting on you.", ro: "Nicio oportunitate nu așteaptă după tine." })}
            </p>
          ) : (
            <>
              <WorkList title={t({ en: "New opportunities", ro: "Oportunități noi" })} rows={WORK.new} />
              <WorkList title={t({ en: "To send", ro: "De trimis" })} rows={WORK.send} />
              <WorkList title={t({ en: "To check", ro: "De verificat" })} rows={WORK.check} />
              <WorkList title={t({ en: "Waiting", ro: "Se așteaptă" })} rows={WORK.wait} />
            </>
          )}
        </div>
      </div>
    </CardFrame>
  );
}

function WorkList({ title, rows }: { title: string; rows: WorkRow[] }) {
  const { t } = useI18n();
  return (
    <section aria-label={title}>
      <Heading top={UNDER_TABS} tone={rows.length ? "ink" : "muted"}>
        {title} · {rows.length}
      </Heading>
      {rows.length > 0 && (
        <CardGrid look="cells">
          {rows.map((r) => (
            <li key={r.id}>
              <a href={href.deals} className="flex flex-col gap-0.5 px-3 py-2 hover:bg-[var(--color-ink-50)]">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)]">{r.client}</span>
                  <span className="shrink-0 text-xs text-[var(--color-ink-500)]">{t(r.waiting)}</span>
                </span>
                <span className="truncate text-xs text-[var(--color-ink-500)]">{t(r.name)}</span>
                <span className="text-xs text-[var(--color-ink-700)]">{r.lines.map((l) => t(l)).join(" · ")}</span>
                {r.lateTodo && <span className="text-xs text-[var(--color-danger)]">{t(r.lateTodo)}</span>}
              </a>
            </li>
          ))}
        </CardGrid>
      )}
    </section>
  );
}

/** The 7 days from today, each a button that shows its tasks in the card. */
function DayStrip({ today, selected, onPick }: { today: string; selected: string; onPick: (day: string) => void }) {
  const { t, lang } = useI18n();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  return (
    <div className="flex h-full items-stretch gap-1 px-1 py-1">
      <ol className="grid min-w-0 flex-1 grid-cols-7 gap-1 px-2">
        {days.map((day) => {
          const count = TODOS.filter((x) => !x.done && x.dueDate === day).length + (day === today ? TODOS.filter((x) => !x.done && x.dueDate < today).length : 0);
          const on = day === selected;
          const isToday = day === today;
          const weekend = [0, 6].includes(weekdayOf(day));
          const label = `${dayLong(day, lang)}: ${count} ${lang === "ro" ? (count === 1 ? "sarcină" : "sarcini") : count === 1 ? "task" : "tasks"}`;
          return (
            <li key={day} className="min-w-0">
              <button
                type="button"
                aria-label={label}
                aria-pressed={on}
                onClick={() => onPick(day)}
                className={cn(
                  "flex h-full w-full min-w-0 cursor-pointer flex-col items-center justify-center rounded-[var(--radius-sm)] transition-colors motion-reduce:transition-none",
                  on ? "bg-[var(--color-brand-500)] text-white" : cn("bg-[var(--color-ink-50)] text-[var(--color-ink-900)] hover:bg-[var(--color-brand-50)]", isToday && "ring-1 ring-[var(--color-brand-500)] ring-inset"),
                )}
              >
                <span className={cn("text-[10px]", on ? "text-white" : weekend ? "text-[var(--color-danger)]" : "text-[var(--color-ink-500)]")}>
                  {isToday ? t({ en: "Today", ro: "Azi" }) : WEEKDAYS[lang][weekdayOf(day)]}
                </span>
                <span className="font-mono text-sm font-semibold">{Number(day.slice(8))}</span>
                <span className={cn("font-mono text-[10px]", on ? "text-white" : count ? "text-[var(--color-brand-700)]" : "text-[var(--color-ink-400)]")}>{count || "·"}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** listTodos: the days of this week that have to-dos, in order. */
export function RangeCard() {
  const { t, lang } = useI18n();
  const monday = addDays(ASSIST_TODAY, -((weekdayOf(ASSIST_TODAY) + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const rows = TODOS.filter((x) => days.includes(x.dueDate));
  const byDay = days.map((day) => ({ day, items: rows.filter((x) => x.dueDate === day) })).filter((d) => d.items.length > 0);
  return (
    <CardFrame
      title={t({ en: "This week", ro: "Săptămâna aceasta" })}
      meta={rows.length}
      action={
        <a href={href.dashboard} className={linkAction}>
          {t({ en: "Calendar", ro: "Calendar" })}
        </a>
      }
    >
      {byDay.map((d) => (
        <div key={d.day}>
          <p className={cn("px-3 pt-2 text-xs font-semibold", d.day === ASSIST_TODAY ? "text-[var(--color-brand-700)]" : "text-[var(--color-ink-900)]")}>{dayLong(d.day, lang)}</p>
          <TodoList items={d.items} />
        </div>
      ))}
    </CardFrame>
  );
}

/** findDeals: opportunities, each with its stage, status and amount. */
export function DealsCard() {
  const { t } = useI18n();
  return (
    <CardFrame
      title={t({ en: "Opportunities", ro: "Oportunități" })}
      meta={SENT_DEALS.length}
      action={
        <a href={href.deals} className={linkAction}>
          {t({ en: "All", ro: "Toate" })}
        </a>
      }
    >
      <CardGrid look="cells">
        {SENT_DEALS.map((d) => (
          <li key={d.id}>
            <a href={href.deals} className="flex h-full w-full flex-col gap-1 px-3 py-2 hover:bg-[var(--color-ink-50)]">
              <span className="flex items-baseline justify-between gap-2">
                <span className="line-clamp-2 min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)]">{d.client}</span>
                <span className="hidden shrink-0 font-mono text-xs text-[var(--color-ink-700)] @sm:inline">{d.amount}</span>
              </span>
              <span className="truncate text-xs text-[var(--color-ink-500)]">{t(d.name)}</span>
              <span className="flex flex-wrap items-center gap-1.5">
                <StageLabel name={t(d.stage)} position={d.position} total={STAGE_TOTAL} />
                <StatusPill tone={d.status.tone}>{t(d.status.label)}</StatusPill>
                <span className="text-xs text-[var(--color-ink-500)]">{t(d.items)}</span>
                <span className="font-mono text-xs text-[var(--color-ink-700)] @sm:hidden">{d.amount}</span>
              </span>
            </a>
          </li>
        ))}
      </CardGrid>
    </CardFrame>
  );
}

/** compareQuotes: up to three ways to build the offer from the prices received. */
export function CompareCard() {
  const { t } = useI18n();
  return (
    <CardFrame title={t({ en: "Offer options", ro: "Variante de ofertă" })} meta={COMPARE.options.length}>
      {COMPARE.missing.length > 0 && (
        <p className="border-b border-[var(--color-ink-100)] bg-[var(--color-warn-tint)] px-3 py-2 text-xs text-[var(--color-ink-900)]">
          {t({ en: "No confirmed price", ro: "Fără preț confirmat" })}: {COMPARE.missing.map((m) => t(m)).join(", ")}
        </p>
      )}
      <ol className="divide-y divide-[var(--color-ink-100)]">
        {COMPARE.options.map((o) => (
          <li key={o.key} className="flex flex-col gap-1 px-3 py-2">
            <span className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 text-sm font-medium text-[var(--color-ink-900)]">{t(o.title)}</span>
              <span className="shrink-0 font-mono text-sm text-[var(--color-ink-900)]">{o.total}</span>
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              {o.best && <StatusPill tone="ok">{t({ en: "Recommended", ro: "Recomandată" })}</StatusPill>}
              <span className="font-mono text-xs text-[var(--color-ink-700)]">{t(o.lead)}</span>
              {o.delivery && (
                <span className="font-mono text-xs text-[var(--color-ink-500)]">
                  {t({ en: "transport", ro: "transport" })} {o.delivery}
                </span>
              )}
            </span>
            <span className="text-xs text-[var(--color-ink-700)]">{o.suppliers.join(", ")}</span>
            {o.reasons.length > 0 && <span className="text-xs text-[var(--color-ink-500)]">{o.reasons.map((r) => t(r)).join(" · ")}</span>}
          </li>
        ))}
      </ol>
      <p className="border-t border-[var(--color-ink-100)] px-3 py-2 text-xs text-[var(--color-ink-700)]">
        {t({ en: "Offer", ro: "Oferta" })} {COMPARE.offer.number}: <span className="font-mono">{COMPARE.offer.net}</span> {t({ en: "before VAT", ro: "fără TVA" })} · {t(COMPARE.offer.status)}
      </p>
    </CardFrame>
  );
}

/** Requests to suppliers and where each one is. */
export function RequestsCard() {
  const { t } = useI18n();
  return (
    <CardFrame title={t({ en: "Requests for quotes", ro: "Cereri de ofertă" })} meta={REQUESTS.length}>
      <CardGrid look="cells">
        {REQUESTS.map((r) => (
          <li key={r.supplier} className="flex flex-col gap-0.5 px-3 py-2">
            <span className="flex items-baseline justify-between gap-2">
              <span className="min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)]">{r.supplier}</span>
              <StatusPill tone={r.status.tone}>{t(r.status.label)}</StatusPill>
            </span>
            <span className="text-xs text-[var(--color-ink-700)]">{t(r.piece)}</span>
            <span className="font-mono text-xs text-[var(--color-ink-500)]">
              {t({ en: "sent", ro: "trimisă" })} {r.sent}
            </span>
          </li>
        ))}
      </CardGrid>
    </CardFrame>
  );
}

/** Card key to card. */
export function ChatCard({ card }: { card: CardKey }) {
  switch (card) {
    case "today":
      return <TodayCard />;
    case "week":
      return <RangeCard />;
    case "sent":
      return <DealsCard />;
    case "compare":
      return <CompareCard />;
    case "requests":
      return <RequestsCard />;
    case "contactWeek":
      return <WeekCard />;
    case "board":
      return <BoardCard />;
    case "people":
      return <PeopleCard lead={topHot} />;
    case "why":
      return <WhyCard lead={topHot} />;
    case "spend":
      return <SpendCard />;
    case "queue":
      return <QueueCard />;
  }
}
