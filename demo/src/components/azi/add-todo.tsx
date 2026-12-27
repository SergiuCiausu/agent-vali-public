import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { Button } from "@agent-vali/ui";
import { useI18n } from "../../i18n";

const field =
  "h-10 rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink-900)] focus:border-[var(--color-brand-500)] focus:outline-none";

/** A manual to-do: what, which day, optional hour. Kept in the page's memory only. */
export function AddTodo({ defaultDay, onAdd }: { defaultDay: string; onAdd: (title: string, day: string, time: string) => void }) {
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(defaultDay);
  const [time, setTime] = useState("");

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !day) return;
    onAdd(title.trim(), day, time);
    setTitle("");
    setTime("");
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{t({ en: "New task", ro: "Sarcină nouă" })}</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t({ en: "New task, e.g. Call Ion about the pumps", ro: "Sarcină nouă, de ex. Sună la Ion pentru pompe" })}
            maxLength={200}
            className={`${field} w-full`}
          />
        </label>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1 sm:flex-none">
            <span className="sr-only">{t({ en: "Day", ro: "Ziua" })}</span>
            <input type="date" value={day} onChange={(e) => setDay(e.target.value)} required className={`${field} w-full`} />
          </label>
          <label className="w-28 shrink-0">
            <span className="sr-only">{t({ en: "Time (optional)", ro: "Ora (opțional)" })}</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`${field} w-full`} />
          </label>
          <Button type="submit" variant="secondary" disabled={!title.trim()}>
            <Plus className="size-4" aria-hidden />
            {t({ en: "Add", ro: "Adaugă" })}
          </Button>
        </div>
      </div>
    </form>
  );
}
