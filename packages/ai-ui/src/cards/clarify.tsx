import { useContext, useState } from "react";
import { FileText, Loader2, MessageCircleQuestion, Send } from "lucide-react";
import { Button, cn, StatusPill, type StatusTone } from "@agent-vali/ui";
import { CardFrame, Folded, splitFocus } from "./cards";
import { CardActionsContext } from "./actions";
import type { ClarifyData, ClarifyQuestionRow, ClarifyRow } from "./data";

const TONE: Record<ClarifyRow["status"], StatusTone> = {
  awaiting_supplier: "neutral",
  awaiting_client: "warn",
  to_supplier: "warn",
  closed: "ok",
};

const SOURCE: Record<NonNullable<ClarifyQuestionRow["answerSource"]>, string> = {
  need: "din nevoia clientului",
  user: "completat de tine",
  client: "de la client",
  other: "dat deja altui furnizor",
};

const missingText = (n: number) => (n === 1 ? "Lipsește un detaliu" : `Lipsesc ${n} detalii`);

/** One detail the supplier asked for: its answer, the app's proposed answer, or a field to fill it in. */
function Detail({ q, onAnswer }: { q: ClarifyQuestionRow; onAnswer?: (answer: string | null) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(answer: string | null) {
    if (!onAnswer) return;
    setBusy(true);
    setError(null);
    try {
      await onAnswer(answer);
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Nu s-a salvat. Încearcă din nou.");
    } finally {
      setBusy(false);
    }
  }

  const editing = !!onAnswer && (draft !== null || (!q.answer && !q.suggestion));
  return (
    <li className="flex flex-col gap-1">
      <span className="text-sm text-[var(--color-ink-900)]">{q.text}</span>
      {q.answer && draft === null && (
        <span className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium text-[var(--color-ok)]">{q.answer}</span>
          {q.answerSource && <span className="text-xs text-[var(--color-ink-500)]">{SOURCE[q.answerSource]}</span>}
          {onAnswer && (
            <button type="button" className="text-xs font-medium text-[var(--color-brand-700)] hover:underline" onClick={() => setDraft(q.answer)}>
              Schimbă
            </button>
          )}
        </span>
      )}
      {!q.answer && q.suggestion && draft === null && (
        <span className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--color-brand-50)] px-2 py-1 text-sm">
          <span className="min-w-0 flex-1 text-[var(--color-ink-900)]">
            {q.suggestion.text} <span className="text-xs text-[var(--color-ink-500)]">({SOURCE[q.suggestion.source]}, de confirmat)</span>
          </span>
          {onAnswer && (
            <>
              <Button size="sm" className="h-8 px-2.5 text-xs" disabled={busy} onClick={() => void save(q.suggestion!.text)}>
                Confirmă
              </Button>
              <Button size="sm" variant="ghost" className="h-8 px-2.5 text-xs" disabled={busy} onClick={() => setDraft(q.suggestion!.text)}>
                Schimbă
              </Button>
              <Button size="sm" variant="ghost" className="h-8 px-2.5 text-xs" disabled={busy} onClick={() => void save(null)}>
                Nu e asta
              </Button>
            </>
          )}
        </span>
      )}
      {!q.answer && !q.suggestion && <span className="text-xs text-[var(--color-ink-500)]">{q.asked ? "întrebat clientul, fără răspuns încă" : "lipsește; completează-l sau întreabă clientul"}</span>}
      {editing && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save(draft?.trim() || null);
          }}
        >
          <input
            aria-label={`Răspuns: ${q.text}`}
            value={draft ?? ""}
            maxLength={2000}
            onChange={(e) => setDraft(e.target.value)}
            className="h-9 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-2 text-sm text-[var(--color-ink-900)]"
          />
          <Button size="sm" type="submit" variant="secondary" disabled={busy || (!q.answer && !draft?.trim())}>
            {busy && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />}
            Salvează
          </Button>
        </form>
      )}
      {error && <span role="alert" className="text-xs text-[var(--color-danger)]">{error}</span>}
    </li>
  );
}

/** The details one supplier needs, per product, and the button that makes the offer request. Deal page and chat. */
export function SupplierDetails({ c, onAnswer, onPrepare, onSkip, skipOff }: {
  c: ClarifyRow;
  onAnswer?: (questionId: string, answer: string | null) => Promise<void>;
  onPrepare?: () => Promise<void>;
  onSkip?: () => void;
  skipOff?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const known = new Set(c.products.map((p) => p.id));
  const groups = [
    ...c.products.map((p) => ({ id: p.id, name: p.name, questions: c.questions.filter((q) => q.needItemId === p.id) })),
    { id: "all", name: c.products.length > 1 ? "Pentru toate produsele" : (c.products[0]?.name ?? "Detalii"), questions: c.questions.filter((q) => !q.needItemId || !known.has(q.needItemId)) },
  ].filter((g) => g.questions.length);
  const editable = c.status === "awaiting_client" || c.status === "to_supplier";
  // A supplier with nothing to add for a product: said plainly, so an empty product isn't read as forgotten.
  const quiet = c.questions.length > 0 && c.products.length > 1 ? c.products.filter((p) => !c.questions.some((q) => q.needItemId === p.id)) : [];

  return (
    <div className="flex flex-col gap-3">
      {groups.map((g) => (
        <section key={g.id} className="flex flex-col gap-1.5">
          <h4 className="text-xs font-semibold text-[var(--color-ink-700)]">{g.name}</h4>
          <ol className="flex flex-col gap-2 border-l-2 border-[var(--color-ink-100)] pl-3">
            {g.questions.map((q) => (
              <Detail key={q.id} q={q} onAnswer={editable && onAnswer ? (a) => onAnswer(q.id, a) : undefined} />
            ))}
          </ol>
        </section>
      ))}
      {quiet.length > 0 && <p className="text-xs text-[var(--color-ink-500)]">Fără întrebări separate pentru: {quiet.map((p) => p.name).join(", ")}</p>}
      {c.status === "awaiting_client" && (
        <div className="flex flex-wrap items-center gap-2">
          {onPrepare && (
            <Button
              size="sm"
              disabled={busy || c.missing > 0}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await onPrepare();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Nu a mers. Încearcă din nou.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <FileText className="size-4" aria-hidden />}
              Pregătește cererea de ofertă
            </Button>
          )}
          {c.missing > 0 && <span className="text-xs text-[var(--color-ink-700)]">{missingText(c.missing)}</span>}
          {onSkip && c.missing > 0 && (
            <Button size="sm" variant="ghost" disabled={skipOff} onClick={onSkip}>
              Cere oferta cu ce avem
            </Button>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-xs text-[var(--color-danger)]">{error}</p>}
    </div>
  );
}

/**
 * The details loop on a deal: for each supplier, what it needs to know, the
 * answers, and what waits; the client's email above. Answers and "Pregătește
 * cererea de ofertă" work from the card; sending always goes through the
 * assistant's confirm card, with the whole email.
 */
export function ClarifyCard({ data: snapshot }: { data: ClarifyData }) {
  const { ask, asking, answerDetail, prepareOffer, useDetails = () => undefined } = useContext(CardActionsContext);
  const data = useDetails(snapshot.dealId) ?? snapshot;
  const e = data.clientEmail;
  const { first, rest } = splitFocus(data.clarifications, snapshot.focus, (c, id) => c.id === id || c.rfqId === id);
  const pendingClient = e && (e.status === "draft" || e.status === "failed");
  const rows = (list: ClarifyRow[]) => (
    <ol className="divide-y divide-[var(--color-ink-100)]">
      {list.map((c) => (
        <li key={c.id} className="flex flex-col gap-1.5 px-3 py-2">
          <p className="flex items-baseline gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium text-[var(--color-ink-900)]">{c.provider}</span>
            <StatusPill tone={c.clientLate ? "danger" : TONE[c.status]}>{c.clientLate ? "clientul întârzie" : c.statusText}</StatusPill>
          </p>
          <p className="text-xs text-[var(--color-ink-500)]">
            {c.products.map((p) => p.name).join(", ")} · runda {Math.min(c.round, c.maxRounds)} din {c.maxRounds}
            {c.clientDueText && c.status === "awaiting_client" ? ` · răspuns așteptat până ${c.clientDueText}` : ""}
          </p>
          <SupplierDetails
            c={c}
            onAnswer={data.canAct && answerDetail ? (q, a) => answerDetail(c.id, q, a) : undefined}
            onPrepare={data.canAct && prepareOffer ? () => prepareOffer(c.id) : undefined}
            onSkip={data.canAct && ask ? () => ask(`Nu mai aștepta detaliile pentru ${c.provider}: pregătește cererea de ofertă cu ce avem.`, { dealId: data.dealId, rfqId: c.rfqId }) : undefined}
            skipOff={asking}
          />
          {ask && data.canAct && c.supplierMail && c.status !== "closed" && (c.supplierMail.status === "draft" || c.supplierMail.status === "failed") && (
            <Button size="sm" className="self-start" disabled={asking} onClick={() => ask(`Trimite lui ${c.provider} cererea de ofertă pregătită.`, { dealId: data.dealId, rfqId: c.rfqId })}>
              <Send className="size-3.5" aria-hidden />
              Trimite cererea de ofertă
            </Button>
          )}
        </li>
      ))}
    </ol>
  );
  return (
    <CardFrame title="Detalii cerute de furnizori" meta={data.open ? `${data.open} deschise` : "toate încheiate"}>
      {data.clarifications.length === 0 ? (
        <p className="px-3 py-3 text-sm text-[var(--color-ink-700)]">Niciun furnizor n-a fost întrebat încă ce detalii îi trebuie. Începe când pleacă cererea pe email.</p>
      ) : (
        <>
          {e && (
            <div className={cn("flex flex-col gap-1 border-b border-[var(--color-ink-100)] px-3 py-2", pendingClient && "bg-[var(--color-warn-tint)]")}>
              <p className="flex items-center gap-2 text-sm font-medium text-[var(--color-ink-900)]">
                <MessageCircleQuestion className="size-4 shrink-0 text-[var(--color-ink-500)]" aria-hidden />
                <span className="min-w-0 flex-1 truncate">Email către client: {e.subject}</span>
                <span className="shrink-0 text-xs font-normal text-[var(--color-ink-500)]">{pendingClient ? "ciornă" : e.sentText ? `trimis ${e.sentText}` : e.status}</span>
              </p>
              <p className="truncate text-xs text-[var(--color-ink-500)]">Către: {e.to ?? "lipsește adresa clientului"}</p>
              {pendingClient && ask && data.canAct && (
                <Button size="sm" className="mt-1 self-start" disabled={asking} onClick={() => ask("Trimite clientului întrebările furnizorilor.", { dealId: data.dealId })}>
                  <Send className="size-3.5" aria-hidden />
                  Întreabă clientul
                </Button>
              )}
            </div>
          )}
          {rows(first.length ? first : rest)}
          {first.length > 0 && rest.length > 0 && <Folded label={rest.length === 1 ? "Încă un furnizor" : `Ceilalți furnizori (${rest.length})`}>{rows(rest)}</Folded>}
        </>
      )}
    </CardFrame>
  );
}
