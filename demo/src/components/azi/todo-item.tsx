import { ArrowRight, CalendarClock, Check, Trash2, X } from "lucide-react";
import { buttonVariants, cn, StatusPill } from "@agent-vali/ui";
import { useI18n } from "../../i18n";
import { href } from "../../router";
import type { Todo } from "../../data/azi";

const iconBtn =
  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-[var(--radius-sm)] text-[var(--color-ink-500)] transition-colors hover:bg-[var(--color-ink-100)] hover:text-[var(--color-ink-900)]";

export type TodoActions = {
  toggle: (id: string) => void;
  tomorrow: (id: string) => void;
  remove: (id: string) => void;
};

/** One to-do on Azi: tick, title, its opportunity, the action, and quick moves. */
export function TodoItem({ todo, overdueDays, actions }: { todo: Todo; overdueDays: number; actions: TodoActions }) {
  const { t } = useI18n();
  const done = todo.status === "done";
  const title = t(todo.title);

  return (
    <li>
      <div className="flex h-full items-start gap-3 px-4 py-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={done ? t({ en: `Reopen: ${title}`, ro: `Redeschide: ${title}` }) : t({ en: `Done: ${title}`, ro: `Gata: ${title}` })}
          onClick={() => actions.toggle(todo.id)}
          className={cn(
            "mt-0.5 grid size-6 shrink-0 cursor-pointer place-items-center rounded-[var(--radius-sm)] border transition-colors",
            done
              ? "border-[var(--color-ok)] bg-[var(--color-ok)] text-white"
              : "border-[var(--color-ink-300)] bg-[var(--color-surface)] hover:border-[var(--color-brand-500)]",
          )}
        >
          {done && <Check className="size-4" aria-hidden />}
        </button>

        {/* Phones: the buttons stay on the right. In columns: under the text. */}
        <div className="flex h-full min-w-0 flex-1 items-start gap-3 sm:flex-col sm:justify-between sm:gap-1 sm:@md:flex-row sm:@md:gap-3">
          <div className="max-w-full min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {todo.dueTime && <span className="font-mono text-sm text-[var(--color-ink-900)]">{todo.dueTime}</span>}
              <span className={cn("min-w-0 text-sm font-medium break-words text-[var(--color-ink-900)]", done && "text-[var(--color-ink-500)] line-through")}>{title}</span>
              {overdueDays > 0 && (
                <StatusPill tone="danger">
                  {overdueDays === 1
                    ? t({ en: "Overdue since yesterday", ro: "Restantă de ieri" })
                    : t({ en: `Overdue ${overdueDays} days`, ro: `Restantă ${overdueDays} zile` })}
                </StatusPill>
              )}
            </div>
            {todo.dealName && (
              <a href={href.deals} className="mt-0.5 block truncate text-sm text-[var(--color-ink-700)] hover:text-[var(--color-brand-600)]">
                {todo.client ? `${todo.client} · ` : ""}
                {t(todo.dealName)}
              </a>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-1 sm:max-w-full sm:@max-md:-ml-2">
            {todo.source === "auto" && todo.actionLabel && !done && (
              <a href={href.deals} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "hidden sm:inline-flex")}>
                {t(todo.actionLabel)}
                <ArrowRight className="size-4" aria-hidden />
              </a>
            )}
            {!done && (
              <button
                type="button"
                className={iconBtn}
                aria-label={t({ en: `Move to tomorrow: ${title}`, ro: `Mută pe mâine: ${title}` })}
                title={t({ en: "Move to tomorrow", ro: "Mută pe mâine" })}
                onClick={() => actions.tomorrow(todo.id)}
              >
                <CalendarClock className="size-4" aria-hidden />
              </button>
            )}
            {todo.source === "manual" ? (
              <button
                type="button"
                className={iconBtn}
                aria-label={t({ en: `Delete: ${title}`, ro: `Șterge: ${title}` })}
                title={t({ en: "Delete", ro: "Șterge" })}
                onClick={() => actions.remove(todo.id)}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            ) : (
              !done && (
                <button
                  type="button"
                  className={iconBtn}
                  aria-label={t({ en: `No longer needed: ${title}`, ro: `Nu mai e nevoie: ${title}` })}
                  title={t({ en: "No longer needed", ro: "Nu mai e nevoie" })}
                  onClick={() => actions.remove(todo.id)}
                >
                  <X className="size-4" aria-hidden />
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </li>
  );
}
