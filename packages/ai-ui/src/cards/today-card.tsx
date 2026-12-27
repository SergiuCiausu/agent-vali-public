import { useContext, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { CalendarCheck, CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { CardGrid, cn } from "@agent-vali/ui";
import { addDays, mondayOf } from "@agent-vali/core/days";
import { formatDayLong, formatWeekday } from "@agent-vali/core/format";
import { CardActionsContext } from "./actions";
import { AppLink, CardFrame, linkAction, TodoList } from "./cards";
import type { RangeData, StripDay, TodayData, TodayWork, TodayWorkRow, TodoRow } from "./data";

/**
 * getToday's card (docs/azi-plan.md): two tabs, the to-dos of a day (today by
 * default) and the opportunities that wait on the user, in one scrolling body.
 *
 * Live in the web app (CardActions.useToday, useDayTodos): the tool's snapshot
 * first, then Convex's data in the same places. Without those hooks (the
 * extension) it shows the snapshot, and the days link to the calendar.
 */

export type TodayTab = "tasks" | "work";
const TABS: TodayTab[] = ["tasks", "work"];

/** The tab it opens on when the user never picked one: the to-dos when some are due, else the opportunities. */
export function defaultTab(d: Pick<TodayData, "overdue" | "todayItems">): TodayTab {
  return d.overdue.length + d.todayItems.length > 0 ? "tasks" : "work";
}

/** Arrow keys, Home and End on the tabs (WAI-ARIA tabs): the tab to go to, or null. */
export function tabForKey(key: string, current: TodayTab): TodayTab | null {
  const i = TABS.indexOf(current);
  switch (key) {
    case "ArrowRight":
      return TABS[(i + 1) % TABS.length]!;
    case "ArrowLeft":
      return TABS[(i - 1 + TABS.length) % TABS.length]!;
    case "Home":
      return TABS[0]!;
    case "End":
      return TABS[TABS.length - 1]!;
    default:
      return null;
  }
}

/** The user's last pick, kept in the browser. No storage (server render, blocked): no pick. */
const PICK_KEY = "agent-vali:today-tab";
function readPick(): TodayTab | null {
  try {
    const v = globalThis.localStorage?.getItem(PICK_KEY);
    return v === "tasks" || v === "work" ? v : null;
  } catch {
    return null;
  }
}
function writePick(tab: TodayTab) {
  try {
    globalThis.localStorage?.setItem(PICK_KEY, tab);
  } catch {
    // Not kept; the card still switches.
  }
}
const noSubscribe = () => () => {};
const noPick = () => null;

export const workCount = (w: TodayWork | undefined) => (w ? w.new.length + w.send.length + w.check.length + w.wait.length : 0);

/** 7 days from `first`, counted from the weeks read (open to-dos), the holidays as the server named them. */
export function weekFrom(first: string, today: string, weeks: Array<RangeData | null | undefined>): StripDay[] {
  const todos = new Map<string, TodoRow>();
  const days = new Map<string, RangeData["days"][number]>();
  for (const w of weeks) {
    for (const t of w?.todos ?? []) todos.set(t.id, t);
    for (const d of w?.days ?? []) days.set(d.day, d);
  }
  const open = [...todos.values()].filter((t) => t.status === "open");
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(first, i);
    return {
      day,
      weekday: day === today ? "Azi" : formatWeekday(day),
      dayNum: Number(day.slice(8)),
      label: formatDayLong(day),
      count: open.filter((t) => t.dueDate === day).length,
      holiday: days.get(day)?.holiday ?? null,
      isToday: day === today,
    };
  });
}

// Sticky offsets in the scrolling body: the tabs are h-11 (44px), the days 60px under them.
const TABS_H = "h-11";
const STRIP = "sticky top-11 z-20 h-[60px]";
const UNDER_STRIP = "top-[104px]";
const UNDER_TABS = "top-11";

export function TodayCard({ data, start }: { data: TodayData; /** Where it opens (tests, a saved view): a tab, a day. */ start?: { tab?: TodayTab; day?: string } }) {
  const { useToday, useDayTodos } = useContext(CardActionsContext);
  const live = useToday?.();
  // Live once loaded; the opportunities stay the snapshot's when the live ones can't be read.
  const d: TodayData = live ? { ...live, work: live.work ?? data.work } : data;
  const today = d.today;
  const canPick = !!useDayTodos;

  const id = useId();
  const [opening] = useState(() => defaultTab(data));
  const stored = useSyncExternalStore(noSubscribe, readPick, noPick);
  const [picked, setPicked] = useState<TodayTab | null>(start?.tab ?? null);
  const tab = picked ?? stored ?? opening;
  const tabRefs = useRef<Record<TodayTab, HTMLButtonElement | null>>({ tasks: null, work: null });

  const [chosen, setChosen] = useState<string | null>(start?.day ?? null);
  const [week, setWeek] = useState(0);
  const sel = canPick && chosen && chosen !== today ? chosen : null;

  // The week shown in the strip, and the selected day's week: Monday-anchored, so equal weeks are one query.
  const firstDay = addDays(today, 7 * week);
  const monA = mondayOf(firstDay);
  const monB = mondayOf(addDays(firstDay, 6));
  const weekA = useDayTodos?.(week !== 0 ? monA : null);
  const weekB = useDayTodos?.(week !== 0 && monB !== monA ? monB : null);
  const selWeek = useDayTodos?.(sel ? mondayOf(sel) : null);

  const strip = week === 0 ? d.strip : weekFrom(firstDay, today, [weekA, weekB]);
  const dayRows = sel && selWeek ? selWeek.todos.filter((t) => t.dueDate === sel) : undefined;
  const shownDay = sel ?? today;
  const holiday = strip.find((x) => x.day === shownDay)?.holiday ?? selWeek?.days.find((x) => x.day === shownDay)?.holiday ?? null;

  const taskCount = sel ? (dayRows?.length ?? strip.find((x) => x.day === sel)?.count ?? 0) : d.overdue.length + d.todayItems.length;
  const counts: Record<TodayTab, number> = { tasks: taskCount, work: workCount(d.work) };
  const labels: Record<TodayTab, string> = { tasks: "Sarcini", work: "Oportunități" };

  function pick(t: TodayTab) {
    setPicked(t);
    writePick(t);
  }
  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const next = tabForKey(e.key, tab);
    if (!next) return;
    e.preventDefault();
    pick(next);
    tabRefs.current[next]?.focus();
  }
  function backToToday() {
    setChosen(null);
    setWeek(0);
  }

  const action = (
    <span className="flex shrink-0 items-center gap-3">
      {tab === "tasks" && sel && (
        <button type="button" onClick={backToToday} className={cn(linkAction, "cursor-pointer")}>
          Înapoi la azi
        </button>
      )}
      <AppLink path="/" className={linkAction}>
        Deschide
      </AppLink>
    </span>
  );

  return (
    <CardFrame title="Azi" meta={tab === "tasks" && sel ? formatDayLong(sel) : d.todayLabel} action={action}>
      <div className="max-h-[min(70vh,560px)] overflow-y-auto overscroll-contain">
        <div role="tablist" aria-label="Azi" onKeyDown={onKey} className={cn("sticky top-0 z-30 flex border-b border-[var(--color-ink-100)] bg-[var(--color-surface)]", TABS_H)}>
          {TABS.map((t) => (
            <button
              key={t}
              ref={(el) => {
                tabRefs.current[t] = el;
              }}
              type="button"
              role="tab"
              id={`${id}-${t}-tab`}
              aria-controls={`${id}-${t}`}
              aria-selected={tab === t}
              tabIndex={tab === t ? 0 : -1}
              onClick={() => pick(t)}
              className={cn(
                "-mb-px flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1 border-b-2 px-2 text-xs font-semibold transition-colors motion-reduce:transition-none",
                tab === t ? "border-[var(--color-brand-500)] text-[var(--color-brand-700)]" : "border-transparent text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)]",
              )}
            >
              {labels[t]} · <span className="font-mono">{counts[t]}</span>
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`${id}-tasks`} aria-labelledby={`${id}-tasks-tab`} hidden={tab !== "tasks"}>
          <div className={cn(STRIP, "border-b border-[var(--color-ink-100)] bg-[var(--color-surface)]")}>
            {canPick ? (
              <DayStrip strip={strip} selected={shownDay} onPick={(day) => setChosen(day === today ? null : day)} onWeek={(step) => setWeek((w) => w + step)} />
            ) : (
              <DayStrip strip={strip} />
            )}
          </div>
          {holiday && <p className="px-3 pt-2 text-xs text-[var(--color-danger)]">{holiday}</p>}
          {sel ? <DayTasks day={sel} rows={dayRows} failed={selWeek === null} /> : <TodayTasks d={d} />}
          <p className="border-t border-[var(--color-ink-100)] px-3 py-2">
            <AppLink path={`/calendar?v=week&d=${shownDay}`} className={linkAction}>
              <CalendarDays className="size-3" aria-hidden /> Deschide în calendar
            </AppLink>
          </p>
        </div>

        <div role="tabpanel" id={`${id}-work`} aria-labelledby={`${id}-work-tab`} hidden={tab !== "work"}>
          <WorkTab work={d.work} />
        </div>
      </div>
    </CardFrame>
  );
}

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

function TodayTasks({ d }: { d: TodayData }) {
  const empty = d.overdue.length === 0 && d.todayItems.length === 0;
  return (
    <>
      {d.overdue.length > 0 && (
        <section aria-label="Restante">
          <Heading tone="danger" top={UNDER_STRIP}>Restante · {d.overdue.length}</Heading>
          <TodoList items={d.overdue} />
        </section>
      )}
      {d.todayItems.length > 0 && (
        <section aria-label="Azi">
          <Heading top={UNDER_STRIP}>Azi · {d.todayItems.length}</Heading>
          <TodoList items={d.todayItems} />
        </section>
      )}
      {empty ? (
        <p className="flex items-center gap-2 px-3 py-3 text-sm text-[var(--color-ink-700)]">
          <CalendarCheck className="size-4 text-[var(--color-ok)]" aria-hidden />
          {d.doneToday > 0 ? `Gata pe azi: ai bifat ${d.doneToday}.` : "Nimic de făcut azi."}
        </p>
      ) : (
        d.doneToday > 0 && <p className="px-3 py-2 text-xs text-[var(--color-ink-500)]">bifat azi: {d.doneToday}</p>
      )}
    </>
  );
}

/** Another day's to-dos, open and done. `rows` undefined: still loading. */
function DayTasks({ day, rows, failed }: { day: string; rows: TodoRow[] | undefined; failed: boolean }) {
  if (failed) return <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">Nu am putut citi ziua asta.</p>;
  if (!rows) return <p className="px-3 py-3 text-sm text-[var(--color-ink-500)]">Se încarcă…</p>;
  if (!rows.length) return <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">Nicio sarcină în ziua asta.</p>;
  return (
    <section aria-label={formatDayLong(day)}>
      <Heading top={UNDER_STRIP}>
        {formatDayLong(day)} · {rows.length}
      </Heading>
      <TodoList items={rows} />
    </section>
  );
}

function WorkTab({ work }: { work: TodayWork | undefined }) {
  if (!work || workCount(work) === 0) {
    return (
      <p className="flex items-center gap-2 px-3 py-3 text-sm text-[var(--color-ink-700)]">
        <CalendarCheck className="size-4 text-[var(--color-ok)]" aria-hidden />
        Nicio oportunitate nu așteaptă după tine.
      </p>
    );
  }
  return (
    <>
      <WorkList title="Oportunități noi" rows={work.new} />
      <WorkList title="De trimis" rows={work.send} />
      <WorkList title="De verificat" rows={work.check} />
      <WorkList title="Se așteaptă" rows={work.wait} />
      {work.more > 0 && (
        <p className="px-3 py-2 text-xs text-[var(--color-ink-500)]">
          Încă {work.more} {work.more === 1 ? "oportunitate neverificată aici" : "oportunități neverificate aici"}:{" "}
          <AppLink path="/deals" className="font-medium text-[var(--color-brand-700)] hover:underline">
            vezi-le în Oportunități
          </AppLink>
        </p>
      )}
    </>
  );
}

/** A place of Azi: every opportunity in it, what waits on it, how long. */
function WorkList({ title, rows }: { title: string; rows: TodayWorkRow[] }) {
  return (
    <section aria-label={title}>
      <Heading top={UNDER_TABS} tone={rows.length ? "ink" : "muted"}>
        {title} · {rows.length}
      </Heading>
      {rows.length > 0 && (
        <CardGrid look="cells">
          {rows.map((r) => (
            <li key={r.dealId}>
              <AppLink path={`/deals/${r.dealId}`} dealLabel={r.client ? `${r.name} – ${r.client}` : r.name} className="flex flex-col gap-0.5 px-3 py-2 hover:bg-[var(--color-ink-50)]">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)]">{r.client ?? r.name}</span>
                  <span className="shrink-0 text-xs text-[var(--color-ink-500)]">{r.waitingText}</span>
                </span>
                {r.client && <span className="truncate text-xs text-[var(--color-ink-500)]">{r.name}</span>}
                <span className="text-xs text-[var(--color-ink-700)]">{r.lines.join(" · ")}</span>
                {r.lateTodo && <span className="text-xs text-[var(--color-danger)]">{r.lateTodo}</span>}
              </AppLink>
            </li>
          ))}
        </CardGrid>
      )}
    </section>
  );
}

/**
 * The 7 days. With `onPick` each day is a button that selects it in the card and
 * the ends page a week; without (the extension) each day opens the calendar.
 */
function DayStrip({ strip, selected, onPick, onWeek }: { strip: StripDay[]; selected?: string; onPick?: (day: string) => void; onWeek?: (step: -1 | 1) => void }) {
  const arrow = "flex w-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-ink-500)] hover:bg-[var(--color-ink-50)] hover:text-[var(--color-ink-900)]";
  return (
    <div className="flex h-full items-stretch gap-1 px-1 py-1">
      {onWeek && (
        <button type="button" aria-label="Săptămâna anterioară" onClick={() => onWeek(-1)} className={arrow}>
          <ChevronLeft className="size-4" aria-hidden />
        </button>
      )}
      <ol className={cn("grid min-w-0 flex-1 grid-cols-7 gap-1", !onWeek && "px-2")}>
        {strip.map((d) => {
          const on = onPick ? d.day === selected : d.isToday;
          const label = `${d.label}: ${d.count} ${d.count === 1 ? "sarcină" : "sarcini"}${d.holiday ? `, ${d.holiday}` : ""}`;
          const cls = cn(
            "flex h-full w-full min-w-0 flex-col items-center justify-center rounded-[var(--radius-sm)] transition-colors motion-reduce:transition-none",
            on
              ? "bg-[var(--color-brand-500)] text-white"
              : cn("bg-[var(--color-ink-50)] text-[var(--color-ink-900)] hover:bg-[var(--color-brand-50)]", d.isToday && "ring-1 ring-[var(--color-brand-500)] ring-inset"),
          );
          const inner = (
            <>
              <span className={cn("text-[10px]", on ? "text-white" : d.holiday ? "text-[var(--color-danger)]" : "text-[var(--color-ink-500)]")}>{d.weekday}</span>
              <span className="font-mono text-sm font-semibold">{d.dayNum}</span>
              <span className={cn("font-mono text-[10px]", on ? "text-white" : d.count ? "text-[var(--color-brand-700)]" : "text-[var(--color-ink-400)]")}>{d.count || "·"}</span>
            </>
          );
          return (
            <li key={d.day} className="min-w-0">
              {onPick ? (
                <button type="button" aria-label={label} aria-pressed={on} onClick={() => onPick(d.day)} className={cn(cls, "cursor-pointer")}>
                  {inner}
                </button>
              ) : (
                <AppLink path={`/calendar?v=week&d=${d.day}`} label={label} className={cls}>
                  {inner}
                </AppLink>
              )}
            </li>
          );
        })}
      </ol>
      {onWeek && (
        <button type="button" aria-label="Săptămâna următoare" onClick={() => onWeek(1)} className={arrow}>
          <ChevronRight className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** The 7 days, each a link to the calendar (kept for hosts that show the strip alone). */
export function WeekStrip({ strip }: { strip: StripDay[] }) {
  return (
    <div className="h-[60px]">
      <DayStrip strip={strip} />
    </div>
  );
}
