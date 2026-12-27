import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Lock, Play, Search } from "lucide-react";
import { cn, StatusPill } from "@agent-vali/ui";
import { useI18n, type Bi } from "../../i18n";
import { href } from "../../router";
import { BACK, OVERDUE, STEP_OPTIONS, type Overdue, type StartKind } from "../../data/azi";
import { cardClass, LeadLink, pBtn } from "./prospect-ui";

const SHOWN = 8;

const START_LABEL: Record<StartKind, Bi> = {
  run: { en: "Starts directly", ro: "Pornește direct" },
  open: { en: "Opens separately", ro: "Se deschide separat" },
  blocked: { en: "Blocked", ro: "Blocat" },
};

const plusDays = (n: number): Bi => ({ en: `+${n} ${n === 1 ? "day" : "days"}`, ro: `+${n} ${n === 1 ? "zi" : "zile"}` });

/** Prospecting on Azi: leads back from a snooze and leads past their step's deadline, each full width. */
export function PipelineToday() {
  const { t } = useI18n();
  return (
    <div className="mt-3 flex flex-col gap-3">
      <section className={cardClass} aria-labelledby="back-heading">
        <h3 id="back-heading" className="border-b border-[var(--color-ink-200)] px-4 py-2.5 text-[12px] font-semibold tracking-[0.06em] text-[var(--color-ink-700)] uppercase">
          {t({ en: "Back from a snooze", ro: "Revin din amânare" })}
        </h3>
        <ul className="divide-y divide-[var(--color-ink-200)]">
          {BACK.map((b) => (
            <li key={b.lead.id} className="px-4 py-2.5 text-[13px]">
              <LeadLink lead={b.lead} />
              {b.note ? <p className="mt-0.5 text-[12.5px] text-[var(--color-ink-700)]">{t(b.note)}</p> : null}
            </li>
          ))}
        </ul>
      </section>
      <OverdueLeadsCard rows={OVERDUE} />
    </div>
  );
}

const selectClass =
  "h-7 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--color-ink-300)] bg-[var(--color-surface)] px-2 text-[12px] text-[var(--color-ink-900)] focus:border-[var(--color-brand-500)] focus:outline-none";

/** Late leads, each with its next step one click away, filters and a bulk run. */
function OverdueLeadsCard({ rows }: { rows: Overdue[] }) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [step, setStep] = useState("");
  const [minDays, setMinDays] = useState(0);
  const [start, setStart] = useState<"" | StartKind>("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState(false);
  const [started, setStarted] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<string | null>(null);

  const filtering = !!query || !!step || minDays > 0 || !!start;
  const filtered = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!query || r.lead.name.toLowerCase().includes(query.toLowerCase())) &&
          (!step || r.step === step) &&
          r.daysOver >= minDays &&
          (!start || r.start === start),
      ),
    [rows, query, step, minDays, start],
  );
  const reset = () => {
    setQuery("");
    setStep("");
    setMinDays(0);
    setStart("");
  };

  const visible = expanded ? filtered : filtered.slice(0, SHOWN);
  const chosen = filtered.filter((r) => selected.has(r.lead.id));
  const runnable = chosen.filter((r) => r.start === "run");
  const allOn = filtered.length > 0 && filtered.every((r) => selected.has(r.lead.id));
  const someOn = chosen.length > 0 && !allOn;
  const allRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = someOn;
  }, [someOn]);

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleAll = () => setSelected(allOn ? new Set() : new Set(filtered.map((r) => r.lead.id)));

  const runSelected = () => {
    const skipped = chosen.length - runnable.length;
    setStarted((s) => new Set([...s, ...runnable.map((r) => r.lead.id)]));
    setSelected(new Set());
    setResult(
      t({
        en: `${runnable.length} ${runnable.length === 1 ? "run started" : "runs started"} (see Runs).${skipped ? ` Skipped: ${skipped}.` : ""}`,
        ro: `${runnable.length} ${runnable.length === 1 ? "rulare pornită" : "rulări pornite"} (vedeți Rulări).${skipped ? ` Omise: ${skipped}.` : ""}`,
      }),
    );
  };

  const th =
    "sticky top-0 z-[1] bg-[var(--color-surface)] px-3 py-2 text-left text-[11px] font-medium tracking-[0.06em] text-[var(--color-ink-500)] uppercase shadow-[inset_0_-1px_0_var(--color-ink-200)]";

  return (
    <section className={cardClass} aria-labelledby="overdue-heading">
      <header className="flex min-h-[44px] flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--color-ink-200)] px-4 py-2">
        <input
          ref={allRef}
          type="checkbox"
          checked={allOn}
          onChange={toggleAll}
          disabled={filtered.length === 0}
          aria-label={allOn ? t({ en: "Deselect the shown leads", ro: "Deselectează leadurile afișate" }) : t({ en: `Select the ${filtered.length} shown leads`, ro: `Selectează cele ${filtered.length} leaduri afișate` })}
          className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--color-brand-600)]"
        />
        <h3 id="overdue-heading" className="text-[12px] font-semibold tracking-[0.06em] text-[var(--color-ink-700)] uppercase">
          {t({ en: "Late leads", ro: "Leaduri întârziate" })}{" "}
          <span className="font-normal tracking-normal text-[var(--color-ink-500)] normal-case">
            · {filtering ? t({ en: `${filtered.length} of ${rows.length}`, ro: `${filtered.length} din ${rows.length}` }) : rows.length}
            {chosen.length > 0 ? t({ en: `, ${chosen.length} selected`, ro: `, ${chosen.length} ${chosen.length === 1 ? "selectat" : "selectate"}` }) : ""}
          </span>
        </h3>
        {chosen.length > 0 ? (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button type="button" className={pBtn("primary")} disabled={runnable.length === 0} onClick={runSelected}>
              <Play size={12} aria-hidden />
              {t({ en: `Run the next steps (${runnable.length})`, ro: `Rulează pașii următori (${runnable.length})` })}
            </button>
          </div>
        ) : null}
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--color-ink-200)] px-4 py-2" role="search" aria-label={t({ en: "Filter the late leads", ro: "Filtrează leadurile întârziate" })}>
        <div className="relative w-full sm:w-56">
          <Search size={13} aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-[var(--color-ink-500)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t({ en: "Search by name", ro: "Caută după nume" })}
            aria-label={t({ en: "Search by the lead's name", ro: "Caută după numele leadului" })}
            className="h-7 w-full rounded-[var(--radius-sm)] border border-[var(--color-ink-300)] bg-[var(--color-surface)] pr-2 pl-8 text-[12.5px] text-[var(--color-ink-900)] focus:border-[var(--color-brand-500)] focus:outline-none"
          />
        </div>
        <select aria-label={t({ en: "Step", ro: "Pas" })} value={step} onChange={(e) => setStep(e.target.value)} className={selectClass}>
          <option value="">{t({ en: "Step: all", ro: "Pas: toți" })}</option>
          {STEP_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {t(o.label)} ({rows.filter((r) => r.step === o.value).length})
            </option>
          ))}
        </select>
        <select aria-label={t({ en: "Delay", ro: "Întârziere" })} value={minDays} onChange={(e) => setMinDays(Number(e.target.value))} className={selectClass}>
          <option value={0}>{t({ en: "Delay: all", ro: "Întârziere: toate" })}</option>
          {[3, 7, 14].map((n) => (
            <option key={n} value={n}>
              {t({ en: `Delay ≥ ${n} days`, ro: `Întârziere ≥ ${n} zile` })}
            </option>
          ))}
        </select>
        <select aria-label={t({ en: "Start", ro: "Pornire" })} value={start} onChange={(e) => setStart(e.target.value as "" | StartKind)} className={selectClass}>
          <option value="">{t({ en: "Start: all", ro: "Pornire: toate" })}</option>
          {(Object.keys(START_LABEL) as StartKind[]).map((k) => (
            <option key={k} value={k}>
              {t(START_LABEL[k])} ({rows.filter((r) => r.start === k).length})
            </option>
          ))}
        </select>
        {filtering ? (
          <button type="button" className={pBtn("link")} onClick={reset}>
            {t({ en: "Reset", ro: "Resetează" })}
          </button>
        ) : null}
      </div>

      {result ? <p role="status" className="border-b border-[var(--color-ink-200)] px-4 py-2 text-[12.5px] text-[var(--color-ink-700)]">{result}</p> : null}

      {filtered.length === 0 ? (
        <p className="px-4 py-6 text-center text-[13px] text-[var(--color-ink-500)]">
          {t({ en: "No lead matches the filters.", ro: "Niciun lead nu se potrivește filtrelor." })}{" "}
          <button type="button" className={pBtn("link", "md")} onClick={reset}>
            {t({ en: "Reset the filters", ro: "Resetează filtrele" })}
          </button>
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-[13px]">
            <thead>
              <tr>
                <th scope="col" className={cn(th, "w-10 pr-0 pl-4")}>
                  <span className="sr-only">{t({ en: "Select", ro: "Selectează" })}</span>
                </th>
                <th scope="col" className={th}>
                  Lead
                </th>
                <th scope="col" className={cn(th, "hidden sm:table-cell")}>
                  {t({ en: "Step", ro: "Pas" })}
                </th>
                <th scope="col" className={cn(th, "hidden sm:table-cell")}>
                  {t({ en: "Delay", ro: "Întârziere" })}
                </th>
                <th scope="col" className={cn(th, "pr-4 text-right")}>
                  {t({ en: "Next step", ro: "Pasul următor" })}
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((o) => {
                const on = selected.has(o.lead.id);
                return (
                  <tr
                    key={o.lead.id}
                    className={cn(
                      "transition-colors duration-150 [&>td]:border-b [&>td]:border-[var(--color-ink-200)] last:[&>td]:border-b-0",
                      on ? "bg-[var(--color-brand-50)] hover:bg-[var(--color-brand-100)]" : "hover:bg-[var(--color-canvas)]",
                    )}
                  >
                    <td className="w-10 py-2.5 pr-0 pl-4 align-middle">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggle(o.lead.id)}
                        aria-label={t({ en: `Select ${o.lead.name}`, ro: `Selectează ${o.lead.name}` })}
                        className="h-4 w-4 cursor-pointer accent-[var(--color-brand-600)]"
                      />
                    </td>
                    <td className="max-w-0 min-w-0 px-3 py-2.5 align-middle sm:max-w-none">
                      <LeadLink lead={o.lead} className="block" />
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--color-ink-500)] sm:hidden">
                        {t(o.stepLabel)}
                        <StatusPill tone="warn">{t(plusDays(o.daysOver))}</StatusPill>
                      </p>
                    </td>
                    <td className="hidden px-3 py-2.5 align-middle text-[12.5px] text-[var(--color-ink-700)] sm:table-cell">{t(o.stepLabel)}</td>
                    <td className="hidden px-3 py-2.5 align-middle whitespace-nowrap sm:table-cell">
                      <StatusPill tone="warn">{t(plusDays(o.daysOver))}</StatusPill>
                    </td>
                    <td className="py-2.5 pr-4 pl-3 text-right align-middle">
                      <NextStep row={o} running={started.has(o.lead.id)} onRun={() => setStarted((s) => new Set([...s, o.lead.id]))} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {filtered.length > SHOWN ? (
        <div className="border-t border-[var(--color-ink-200)] px-4 py-2">
          <button type="button" className={pBtn("link")} onClick={() => setExpanded((e) => !e)} aria-expanded={expanded}>
            {expanded ? t({ en: "Show fewer", ro: "Arată mai puține" }) : t({ en: `Show ${filtered.length - SHOWN} more`, ro: `Arată încă ${filtered.length - SHOWN}` })}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** The row's next step: runs it, opens its page, or says why it can't run yet. */
function NextStep({ row, running, onRun }: { row: Overdue; running: boolean; onRun: () => void }) {
  const { t } = useI18n();
  const inert =
    "inline-flex h-7 max-w-full cursor-not-allowed items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-ink-50)] px-2.5 text-[12px] font-medium text-[var(--color-ink-500)]";
  const label = <span className="truncate">{t(row.next)}</span>;
  const cost = row.credits ? (
    <span className="rounded-[var(--radius-sm)] bg-[var(--color-warn-tint)] px-1.5 text-[10.5px] text-[var(--color-warn)] max-sm:hidden">{t({ en: "credits", ro: "credite" })}</span>
  ) : null;

  if (row.start === "blocked") {
    return (
      <span tabIndex={0} aria-disabled="true" title={row.reason ? t(row.reason) : undefined} className={inert}>
        <Lock size={12} aria-hidden className="shrink-0" /> {label}
      </span>
    );
  }
  if (running) {
    return (
      <span aria-disabled="true" aria-live="polite" className={inert}>
        <Play size={12} aria-hidden className="shrink-0" /> {t({ en: "Running…", ro: "Rulează…" })}
      </span>
    );
  }
  if (row.start === "open") {
    return (
      <a href={href.lead(row.lead.id)} className={pBtn("secondary", "sm", "max-w-full max-sm:whitespace-normal")}>
        {label} <ArrowRight size={12} aria-hidden className="shrink-0" />
      </a>
    );
  }
  return (
    <button type="button" onClick={onRun} className={pBtn("secondary", "sm", "max-w-full")}>
      <Play size={12} aria-hidden className="shrink-0" /> {label} {cost}
    </button>
  );
}
