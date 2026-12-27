import { useState } from "react";
import { CircleCheck, FileText, MessageCircle, Trash2 } from "lucide-react";
import { Button, buttonVariants, cn, PopupDialog, StatusPill } from "@agent-vali/ui";
import { useI18n } from "../i18n";
import { PAST_THREADS, REQUESTS, SCRIPTS } from "../data/assistant";
import { AssistantChat, finishedParts, newId, pendingIn, type AssistantPart, type Thread } from "../components/assistant/chat";

/**
 * /assistant, laid out like the app's: the list of past conversations on the left,
 * "To confirm" and "Requests for quotes" above the chat, the chat on the right.
 * The conversations and answers are scripted on made-up data.
 */

function pastThreads(): Thread[] {
  return PAST_THREADS.map((p) => {
    const s = SCRIPTS.find((x) => x.id === p.script)!;
    const parts: AssistantPart[] = finishedParts(s, p.approved === false ? "wait" : "approve");
    return { id: p.id, title: p.title, messages: [{ id: newId("m"), role: "user", text: s.q, files: [] }, { id: newId("m"), role: "assistant", parts }] };
  });
}

const blank = (): Thread => ({ id: newId("th"), title: null, messages: [] });

export function Assistant() {
  const { t } = useI18n();
  const [threads, setThreads] = useState<Thread[]>(pastThreads);
  const [draft, setDraft] = useState<Thread>(blank);
  const [currentId, setCurrentId] = useState<string>(draft.id);
  // Opened from "To confirm": the chat starts with the popup open.
  const [review, setReview] = useState(false);
  const [dialog, setDialog] = useState<"waiting" | "requests" | null>(null);

  const current = threads.find((x) => x.id === currentId) ?? draft;
  const saved = threads.some((x) => x.id === currentId);
  const waiting = threads.filter((x) => pendingIn(x.messages) > 0);
  const waitingCount = waiting.reduce((n, x) => n + pendingIn(x.messages), 0);

  /** Applies a change to one conversation; a new one joins the list with its first message. */
  function update(id: string, fn: (th: Thread) => Thread) {
    setThreads((list) => {
      if (list.some((x) => x.id === id)) return list.map((x) => (x.id === id ? fn(x) : x));
      const next = fn(draft.id === id ? draft : { id, title: null, messages: [] });
      return next.messages.length ? [next, ...list] : list;
    });
  }

  function open(id: string | null, toReview = false) {
    setReview(toReview);
    if (id) setCurrentId(id);
    else {
      const d = blank();
      setDraft(d);
      setCurrentId(d.id);
    }
  }

  function remove(id: string) {
    setThreads((list) => list.filter((x) => x.id !== id));
    if (id === currentId) open(null);
  }

  const topButton = buttonVariants({ size: "sm", variant: "secondary" });

  return (
    <div className="grid h-[calc(100dvh-10rem)] min-h-[28rem] gap-4 md:grid-cols-[16rem_1fr]">
      <aside aria-label={t({ en: "Conversations", ro: "Conversații" })} className="hidden min-h-0 flex-col overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-sm)] md:flex">
        <h2 className="border-b border-[var(--color-ink-100)] px-3 py-2 text-sm font-semibold text-[var(--color-ink-900)]">{t({ en: "Conversations", ro: "Conversații" })}</h2>
        <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {threads.length === 0 ? (
            <li className="px-2 py-1.5 text-sm text-[var(--color-ink-500)]">{t({ en: "No conversations yet.", ro: "Nicio conversație încă." })}</li>
          ) : (
            threads.map((th) => {
              const title = th.title ? t(th.title) : t({ en: "Untitled", ro: "Fără titlu" });
              return (
                <li key={th.id} className="flex items-center">
                  <button
                    type="button"
                    onClick={() => open(th.id)}
                    aria-current={th.id === currentId ? "true" : undefined}
                    className={cn(
                      "flex min-w-0 flex-1 items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-sm transition-colors",
                      th.id === currentId ? "bg-[var(--color-brand-50)] text-[var(--color-brand-800)]" : "text-[var(--color-ink-700)] hover:bg-[var(--color-ink-50)]",
                    )}
                  >
                    <MessageCircle className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">{title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(th.id)}
                    aria-label={`${t({ en: "Delete the conversation", ro: "Șterge conversația" })} ${title}`}
                    title={t({ en: "Delete the conversation", ro: "Șterge conversația" })}
                    className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-sm)] text-[var(--color-ink-500)] hover:bg-[var(--color-ink-50)]"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </aside>
      <div className="flex min-h-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {saved && current.messages.length > 0 ? (
            <button type="button" onClick={() => setDialog("requests")} className="inline-flex items-center gap-1.5 self-center text-sm text-[var(--color-brand-700)] underline-offset-2 hover:underline">
              <FileText className="size-4 shrink-0" aria-hidden />
              {t({ en: `${REQUESTS.length} requests for quotes in progress`, ro: `${REQUESTS.length} cereri de ofertă în lucru` })}
            </button>
          ) : (
            <span />
          )}
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={() => setDialog("waiting")} aria-haspopup="dialog" title={t({ en: "To confirm", ro: "De confirmat" })} className={topButton}>
              <CircleCheck className="size-4" aria-hidden />
              <span className="hidden whitespace-nowrap xl:inline">{t({ en: "To confirm", ro: "De confirmat" })}</span>
              {waitingCount > 0 && <span className="font-mono text-xs">{waitingCount}</span>}
            </button>
            <button type="button" onClick={() => setDialog("requests")} aria-haspopup="dialog" title={t({ en: "Requests for quotes", ro: "Cereri de ofertă" })} className={topButton}>
              <FileText className="size-4" aria-hidden />
              <span className="hidden whitespace-nowrap xl:inline">{t({ en: "Requests for quotes", ro: "Cereri de ofertă" })}</span>
              <span className="font-mono text-xs">{REQUESTS.length}</span>
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden rounded-[var(--radius-lg)] shadow-[var(--shadow-sm)]">
          <AssistantChat key={current.id} thread={current} reviewOnOpen={review} onChange={(fn) => update(current.id, fn)} onNew={() => open(null)} />
        </div>
      </div>

      {dialog === "waiting" && (
        <PopupDialog
          title={t({ en: "Waiting for your confirmation", ro: "Așteaptă confirmarea ta" })}
          wide
          onClose={() => setDialog(null)}
          footer={
            <Button variant="secondary" onClick={() => setDialog(null)}>
              {t({ en: "Close", ro: "Închide" })}
            </Button>
          }
        >
          {waiting.length === 0 ? (
            <p className="text-sm text-[var(--color-ink-700)]">
              {t({
                en: "Nothing to confirm. When the assistant wants to change or send something, it shows here until you answer.",
                ro: "Nimic de confirmat. Când asistentul vrea să modifice sau să trimită ceva, apare aici până răspunzi.",
              })}
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {waiting.map((th) => {
                const question = th.messages.find((m) => m.role === "user");
                const changes = th.messages.flatMap((m) => (m.role === "assistant" ? m.parts.filter((p) => p.type === "write" && p.state === "confirm") : []));
                return (
                  <li key={th.id} className="rounded-[var(--radius-md)] border border-[var(--color-ink-200)] p-3">
                    <p className="flex items-center gap-1.5 text-xs text-[var(--color-ink-500)]">
                      <MessageCircle className="size-3.5 shrink-0" aria-hidden />
                      <span className="min-w-0 truncate">
                        {t({ en: "Conversation", ro: "Conversația" })}: <span className="font-medium text-[var(--color-ink-900)]">{th.title ? t(th.title) : t({ en: "Untitled", ro: "Fără titlu" })}</span>
                        {th.id === currentId && t({ en: " (open now)", ro: " (deschisă acum)" })}
                      </span>
                    </p>
                    {question?.role === "user" && (
                      <p className="mt-1 text-sm break-words text-[var(--color-ink-700)]">
                        {t({ en: "On your question", ro: "La întrebarea ta" })}: „{t(question.text)}”
                      </p>
                    )}
                    <ul className="mt-2 list-disc pl-5 text-sm font-medium text-[var(--color-ink-900)]">
                      {changes.map((p) => (p.type === "write" ? <li key={p.id}>{t(p.step.summary)}</li> : null))}
                    </ul>
                    <div className="mt-2 flex justify-end">
                      <Button
                        size="sm"
                        onClick={() => {
                          setDialog(null);
                          open(th.id, true);
                        }}
                      >
                        {t({ en: "Open and answer", ro: "Deschide și răspunde" })}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </PopupDialog>
      )}

      {dialog === "requests" && (
        <PopupDialog
          title={t({ en: "Requests for quotes", ro: "Cereri de ofertă" })}
          wide
          onClose={() => setDialog(null)}
          footer={
            <Button variant="secondary" onClick={() => setDialog(null)}>
              {t({ en: "Close", ro: "Închide" })}
            </Button>
          }
        >
          <ul className="flex flex-col divide-y divide-[var(--color-ink-100)]">
            {REQUESTS.map((r) => (
              <li key={r.supplier} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-[var(--color-ink-900)]">{r.supplier}</span>
                  <span className="block text-xs text-[var(--color-ink-500)]">
                    {t(r.piece)} · {t({ en: "sent", ro: "trimisă" })} <span className="font-mono">{r.sent}</span>
                  </span>
                </span>
                <StatusPill tone={r.status.tone}>{t(r.status.label)}</StatusPill>
              </li>
            ))}
          </ul>
        </PopupDialog>
      )}
    </div>
  );
}
