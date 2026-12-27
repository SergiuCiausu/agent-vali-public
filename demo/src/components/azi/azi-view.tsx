import { useState } from "react";
import { CalendarCheck, ClipboardCheck, Hourglass, Inbox, Send } from "lucide-react";
import { CardGrid, cn, EmptyState } from "@agent-vali/ui";
import { useI18n } from "../../i18n";
import { href } from "../../router";
import { addDays, DEMO_TODAY, HOLIDAYS, LATER_COUNTS, TODOS, WORK, WORK_MORE, type Todo } from "../../data/azi";
import { AddTodo } from "./add-todo";
import { dayNum, longDay, weekdayShort } from "./dates";
import { LeadHandoffs } from "./lead-handoffs";
import { TodoItem, type TodoActions } from "./todo-item";
import { WorkSection } from "./work-section";

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Azi: what waits on each opportunity, the leads received, the to-dos, the next 7 days. */
export function AziView() {
  const { t } = useI18n();
  const [todos, setTodos] = useState<Todo[]>(TODOS);
  const today = DEMO_TODAY;

  const actions: TodoActions = {
    toggle: (id) => setTodos((all) => all.map((x) => (x.id === id ? { ...x, status: x.status === "done" ? "open" : "done" } : x))),
    tomorrow: (id) => setTodos((all) => all.map((x) => (x.id === id ? { ...x, day: addDays(today, 1) } : x))),
    remove: (id) => setTodos((all) => all.filter((x) => x.id !== id)),
  };
  const add = (title: string, day: string, time: string) =>
    setTodos((all) => [...all, { id: `n${all.length + 1}-${Date.now()}`, title: { en: title, ro: title }, day, ...(time ? { dueTime: time } : {}), source: "manual", status: "open" }]);

  const overdue = todos.filter((x) => x.status === "open" && x.day < today);
  const todayItems = todos.filter((x) => x.day === today).sort((a, b) => (a.dueTime ?? "99").localeCompare(b.dueTime ?? "99"));
  const doneToday = todayItems.filter((x) => x.status === "done").length;
  const empty = overdue.length === 0 && todayItems.length === 0;

  const strip = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i);
    const count = todos.filter((x) => x.day === day && x.status === "open").length + (LATER_COUNTS[day] ?? 0);
    return { day, count, isToday: i === 0, holiday: HOLIDAYS[day] ? t(HOLIDAYS[day]) : null };
  });

  return (
    <div className="flex flex-col gap-6">
      <WorkSection id="noi" title={t({ en: "New opportunities", ro: "Oportunități noi" })} icon={Inbox} rows={WORK.new} tone="brand" />
      <WorkSection id="trimis" title={t({ en: "To send", ro: "De trimis" })} icon={Send} rows={WORK.send} />
      <WorkSection id="verificat" title={t({ en: "To check", ro: "De verificat" })} icon={ClipboardCheck} rows={WORK.check} />
      <WorkSection id="asteapta" title={t({ en: "Waiting", ro: "Se așteaptă" })} icon={Hourglass} rows={WORK.wait} folded />
      <p className="text-xs text-[var(--color-ink-500)]">
        {t({ en: `${WORK_MORE} more opportunities not checked here: `, ro: `Încă ${WORK_MORE} oportunități neverificate aici: ` })}
        <a href={href.deals} className="font-medium text-[var(--color-brand-700)] hover:underline">
          {t({ en: "see them in Opportunities", ro: "vezi-le în Oportunități" })}
        </a>
      </p>

      <LeadHandoffs />

      <Strip strip={strip} />

      {overdue.length > 0 && <List title={t({ en: "Overdue", ro: "Restante" })} items={overdue} today={today} actions={actions} danger />}

      {empty ? (
        <EmptyState
          icon={CalendarCheck}
          title={doneToday > 0 ? t({ en: "Done for today", ro: "Gata pe azi" }) : t({ en: "Nothing to do today", ro: "Nimic de făcut azi" })}
          description={t({
            en: "Tasks show up here when a new need arrives or when you add one.",
            ro: "Sarcinile apar aici când sosește o nevoie nouă sau când adaugi una.",
          })}
        />
      ) : (
        todayItems.length > 0 && <List title={t({ en: "Today", ro: "Azi" })} items={todayItems} today={today} actions={actions} />
      )}

      <section aria-label={t({ en: "Add a task", ro: "Adaugă o sarcină" })} className="rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-sm)]">
        <AddTodo defaultDay={today} onAdd={add} />
      </section>
    </div>
  );
}

function List({ title, items, today, actions, danger }: { title: string; items: Todo[]; today: string; actions: TodoActions; danger?: boolean }) {
  return (
    <section aria-label={title}>
      <h2 className={cn("mb-2 text-sm font-semibold", danger ? "text-[var(--color-danger)]" : "text-[var(--color-ink-900)]")}>
        {title} <span className="font-mono font-normal">{items.length}</span>
      </h2>
      <CardGrid look="cards">
        {items.map((x) => (
          <TodoItem key={x.id} todo={x} overdueDays={x.status === "open" ? Math.max(0, daysBetween(x.day, today)) : 0} actions={actions} />
        ))}
      </CardGrid>
    </section>
  );
}

function Strip({ strip }: { strip: Array<{ day: string; count: number; isToday: boolean; holiday: string | null }> }) {
  const { t, lang } = useI18n();
  return (
    <section aria-labelledby="urmatoarele" className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <h2 id="urmatoarele" className="text-sm font-semibold text-[var(--color-ink-900)]">
          {t({ en: "Next 7 days", ro: "Următoarele 7 zile" })}
        </h2>
      </div>
      <ol className="grid grid-cols-7 gap-1.5">
        {strip.map((d) => {
          const tasks = d.count === 1 ? t({ en: "task", ro: "sarcină" }) : t({ en: "tasks", ro: "sarcini" });
          return (
            <li key={d.day}>
              <div
                aria-label={`${longDay(d.day, lang)}: ${d.count} ${tasks}${d.holiday ? `, ${d.holiday}` : ""}`}
                title={d.holiday ?? undefined}
                className={cn(
                  "flex flex-col items-center gap-0.5 rounded-[var(--radius-md)] px-1 py-2 transition-colors",
                  d.isToday ? "bg-[var(--color-brand-500)] text-white" : "bg-[var(--color-surface)] text-[var(--color-ink-900)] shadow-[var(--shadow-sm)] hover:bg-[var(--color-brand-50)]",
                )}
              >
                <span className={cn("text-[11px] font-medium", d.isToday ? "text-white" : d.holiday ? "text-[var(--color-danger)]" : "text-[var(--color-ink-500)]")}>
                  {weekdayShort(d.day, lang)}
                </span>
                <span className="font-mono text-base font-semibold">{dayNum(d.day)}</span>
                <span className={cn("font-mono text-xs", d.isToday ? "text-white" : d.count ? "text-[var(--color-brand-700)]" : "text-[var(--color-ink-400)]")}>
                  {d.count || "·"}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
