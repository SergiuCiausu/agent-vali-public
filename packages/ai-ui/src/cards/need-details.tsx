import { useContext } from "react";
import { Button } from "@agent-vali/ui";
import { CardActionsContext } from "./actions";
import type { NeedDetailView } from "./need-data";

/**
 * What the client still has to say before any request goes to suppliers
 * (docs/details-before-requests-plan.md). The buttons ask the assistant, so
 * every change still goes through its confirmation.
 */
export function NeedDetails({ dealId, list, legacy }: { dealId: string; list: NeedDetailView[] | undefined; legacy?: string[] }) {
  const { ask, asking } = useContext(CardActionsContext);
  const rows = list ?? [];
  const open = rows.filter((d) => d.status === "open");
  const done = rows.filter((d) => d.status !== "open");
  // Splits made before the rule: their questions are only shown.
  if (!rows.length) {
    if (!legacy?.length) return null;
    return (
      <div className="border-t border-[var(--color-ink-100)] px-3 py-2">
        <p className="text-xs font-medium text-[var(--color-ink-900)]">De întrebat clientul</p>
        <ul className="mt-0.5 list-disc pl-4 text-xs text-[var(--color-ink-700)]">
          {legacy.slice(0, 5).map((q, k) => (
            <li key={k}>{q}</li>
          ))}
        </ul>
      </div>
    );
  }
  const asked = open.length > 0 && open.every((d) => d.askedClient);
  return (
    <div className={`border-t border-[var(--color-ink-100)] px-3 py-2 ${open.length ? "bg-[var(--color-warn-tint)]" : ""}`}>
      <p className="text-xs font-medium text-[var(--color-ink-900)]">
        {open.length
          ? `De la client, înainte de cereri: ${open.length === 1 ? "un detaliu lipsă" : `${open.length} detalii lipsă`}${asked ? " (întrebat, așteaptă răspuns)" : ""}`
          : "Detaliile clientului sunt complete"}
      </p>
      {open.length > 0 && (
        <ul className="mt-0.5 list-disc pl-4 text-xs text-[var(--color-ink-900)]">
          {open.slice(0, 8).map((d) => (
            <li key={d.id}>
              {d.item ? <span className="text-[var(--color-ink-500)]">{d.item}: </span> : null}
              {d.text}
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <ul className="mt-1 pl-4 text-xs text-[var(--color-ink-700)]">
          {done.slice(0, 8).map((d) => (
            <li key={d.id}>
              {d.text} <span className="text-[var(--color-ink-900)]">{d.status === "answered" ? `→ ${d.answer}` : "→ cerut fără el"}</span>
            </li>
          ))}
        </ul>
      )}
      {ask && open.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" className="h-8 px-2.5 text-xs" disabled={asking} onClick={() => ask("Vreau să răspund eu la detaliile care lipsesc de la client.", { dealId })}>
            Răspund eu
          </Button>
          {!asked && (
            <Button size="sm" variant="secondary" className="h-8 px-2.5 text-xs" disabled={asking} onClick={() => ask("Pregătește emailul către client cu detaliile care lipsesc și arată-mi-l.", { dealId })}>
              Întreabă clientul
            </Button>
          )}
          <Button size="sm" variant="ghost" className="h-8 px-2.5 text-xs" disabled={asking} onClick={() => ask("Cere ofertele fără detaliile care lipsesc.", { dealId })}>
            Cere fără ele
          </Button>
        </div>
      )}
    </div>
  );
}
