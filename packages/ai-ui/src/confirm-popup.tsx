import { useContext, useState } from "react";
import { AlertCircle } from "lucide-react";
import { GUARDED_TOOLS } from "@agent-vali/core/voice_answer";
import { Button, PopupDialog, useVoicePopup } from "@agent-vali/ui";
import { CardActionsContext } from "./cards/actions";
import type { ToolPartState, useChat } from "./use-chat";

type Chat = ReturnType<typeof useChat>;

/**
 * When the confirmations' popup is open. It opens by itself when an answer
 * that asks for one ends, not for a conversation opened again: there the chat
 * only says that something waits. `openThread`: a conversation opened from the
 * list of waiting confirmations, whose popup opens once it is loaded.
 */
export function useConfirmPopup(chat: Pick<Chat, "busy" | "loading" | "pending" | "threadId">, openThread: string | null = null) {
  const [open, setOpen] = useState(false);
  // An answer ran in this conversation since the popup last opened.
  const [answered, setAnswered] = useState(false);
  const [wanted, setWanted] = useState(openThread);

  if (chat.busy || chat.loading) {
    if (open) setOpen(false);
    if (answered !== chat.busy) setAnswered(chat.busy);
    if (chat.busy && !chat.loading && wanted) setWanted(null);
  } else if (chat.pending > 0 && (answered || (wanted && wanted === chat.threadId))) {
    setOpen(true);
    setAnswered(false);
    setWanted(null);
  }

  return {
    open: open && chat.pending > 0 && !chat.busy && !chat.loading,
    show: () => setOpen(true),
    close: () => setOpen(false),
    /** Opens as soon as this conversation is loaded. */
    showFor: (threadId: string) => setWanted(threadId),
  };
}

/**
 * Every change the assistant waits with, in one popup over the darkened app.
 * Nothing runs until Confirmă. Closing it answers nothing: the changes keep
 * waiting, and the chat's "Vezi" opens it again.
 */
export function ConfirmPopup({ chat, onClose }: { chat: Pick<Chat, "messages" | "pending" | "error" | "decide" | "decideMany" | "decideAll">; onClose: () => void }) {
  const parts = chat.messages.flatMap((m) => m.parts.filter((p): p is ToolPartState => p.type === "tool" && (p.state === "confirm" || p.state === "chosen")));
  const only = parts.length === 1 ? parts[0]! : null;
  const untouched = chat.pending === parts.length;
  const asks = (p: ToolPartState) => p.question ?? p.summary ?? p.name;
  const title = only ? (only.question ?? `Confirmi? ${only.summary ?? only.name}`) : `Confirmi cele ${parts.length} modificări?`;
  const hint = useVoicePopup({
    items: parts.map((p) => ({ id: p.id, guarded: GUARDED_TOOLS.has(p.name), open: p.state === "confirm" })),
    say: only ? title : [title, ...parts.map((p, i) => `${i + 1}: ${asks(p)}`)].join(". "),
    details: parts.map((p) => [asks(p), ...(p.lines ?? [])].join(". ")).join(". "),
    decide: (decisions) => void chat.decideMany(decisions),
    close: onClose,
  });
  return (
    <PopupDialog
      title={title}
      voiceHint={hint}
      wide
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={onClose}>
            Închide, răspund mai târziu
          </Button>
          <Button variant="secondary" onClick={() => void chat.decideAll(false)}>
            {only ? "Renunță" : untouched ? "Renunță la toate" : "Renunță la restul"}
          </Button>
          <Button onClick={() => void chat.decideAll(true)}>{only ? "Confirmă" : `Confirmă ${untouched ? "toate" : "restul"} (${chat.pending})`}</Button>
        </>
      }
    >
      {chat.error && (
        <p role="alert" className="mb-3 flex items-start gap-2 rounded-[var(--radius-md)] bg-[var(--color-danger-tint)] px-3 py-2 text-[var(--color-danger)]">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {chat.error}
        </p>
      )}
      {only ? (
        <Lines part={only} />
      ) : (
        <ul className="flex flex-col gap-3">
          {parts.map((p) => (
            <li key={p.id} className="rounded-[var(--radius-md)] border border-[var(--color-ink-200)] p-3">
              <h3 className="mb-1 font-semibold break-words text-[var(--color-ink-900)]">{asks(p)}</h3>
              <Lines part={p} />
              <div className="mt-2 flex items-center justify-end gap-2">
                {p.state === "chosen" ? (
                  <span role="status" className="text-xs text-[var(--color-ink-500)]">
                    {p.approve ? "Confirmat" : "Renunțat"}. Se aplică după ce răspunzi la toate.
                  </span>
                ) : (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => void chat.decide(p.id, false)}>
                      Renunță
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void chat.decide(p.id, true)}>
                      Confirmă
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </PopupDialog>
  );
}

function Lines({ part }: { part: ToolPartState }) {
  const { confirmPreview } = useContext(CardActionsContext);
  return (
    <>
      {!!part.lines?.length && (
        <ul className="flex flex-col gap-1 text-sm text-[var(--color-ink-700)]">
          {part.lines.map((l, i) => (
            <li key={i} className="break-words">
              {l}
            </li>
          ))}
        </ul>
      )}
      {part.preview && confirmPreview ? confirmPreview(part.preview) : null}
    </>
  );
}
