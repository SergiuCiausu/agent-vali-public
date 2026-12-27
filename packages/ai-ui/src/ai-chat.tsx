import { Fragment, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Eye, FileImage, FileSpreadsheet, FileText, Loader2, Paperclip, Plus, Square, X } from "lucide-react";
import { ACCEPT, type ChatFileKind } from "@agent-vali/core/chat_files";
import { formatFileSize } from "@agent-vali/core/format";
import { screenLabel } from "@agent-vali/core/screen_context";
import { Button, cn } from "@agent-vali/ui";
import { CardActionsContext } from "./cards/actions";
import { LinkContext } from "./cards/cards";
import type { PageContext } from "./protocol";
import { messageDisplay } from "./display";
import { isAppLink } from "./links";
import { ConfirmPopup, useConfirmPopup } from "./confirm-popup";
import { LookupRow, StepLine, ToolPart, WaitingBar } from "./tool-part";
import { shownParts } from "./shown-parts";
import { useChat, type ChatTransport, type Part } from "./use-chat";
import { useAttachments, type Attachment } from "./use-attachments";
import { ModelPicker } from "./model-picker";
import { publishScreen, useScreen } from "./screen";

export const DEFAULT_SUGGESTIONS = ["Ce am de făcut azi?", "Ce am săptămâna asta?", "Ce oferte am trimise?"];

type Props = {
  transport: ChatTransport;
  /** Web app origin, for card links. */
  appUrl: string;
  /** Extension: links open in a new tab. */
  newTab?: boolean;
  initialThreadId?: string | null;
  /** Opened from the list of waiting confirmations: their popup opens once the conversation is loaded. */
  reviewOnOpen?: boolean;
  onThreadChange?: (threadId: string | null) => void;
  suggestions?: string[];
  /** Extension only: reads the current tab when the user attaches it (X3). */
  getPage?: () => Promise<PageContext | null>;
  autoFocus?: boolean;
  /** Extra controls in the header, e.g. close. */
  headerEnd?: ReactNode;
};

/** The assistant chat, shared by the extension panel and the /assistant page. */
export function AiChat({ transport, appUrl, newTab = false, initialThreadId, reviewOnOpen = false, onThreadChange, suggestions = DEFAULT_SUGGESTIONS, getPage, autoFocus, headerEnd }: Props) {
  const chat = useChat(transport, initialThreadId);
  const { stepPreviews, hasCard } = useContext(CardActionsContext);
  const review = useConfirmPopup(chat, reviewOnOpen ? (initialThreadId ?? null) : null);
  const shows = useMemo(() => shownParts(chat.messages, hasCard), [chat.messages, hasCard]);
  const lastId = chat.messages.at(-1)?.role === "assistant" ? chat.messages.at(-1)!.id : null;
  const [input, setInput] = useState("");
  const [page, setPage] = useState<PageContext | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  // What's on screen in the app (screen.ts): goes with each message until the user drops it.
  const screen = useScreen();
  const files = useAttachments(transport);
  // Over the panel with files: a counter, as dragleave fires on every child.
  const [dragDepth, setDragDepth] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onThreadChange?.(chat.threadId);
  }, [chat.threadId, onThreadChange]);

  // Follow the answer as it streams, unless the user scrolled up to read.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight;
  }, [chat.messages]);

  const canSend = (text: string) => (!!text.trim() || files.ready.length > 0) && !files.uploading && !chat.busy;

  async function submit(text: string) {
    if (!canSend(text)) return;
    setInput("");
    const attached = page;
    setPage(null);
    const sent = files.ready;
    const ok = await chat.send(text, attached, undefined, sent);
    // The files went with the message; on a failure they stay in the box, with the text.
    if (ok) files.clear();
    else setInput((now) => now || text);
    inputRef.current?.focus();
  }

  /** Ctrl+V: files and screenshots. A copy from Excel or Word also carries a picture of the text: the text wins. */
  function onPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const list = [...e.clipboardData.files];
    if (!list.length) return;
    const text = e.clipboardData.getData("text/plain");
    if (text.trim() && list.every((f) => f.type.startsWith("image/"))) return;
    e.preventDefault();
    files.add(list);
  }

  const hasFiles = (e: React.DragEvent) => [...e.dataTransfer.types].includes("Files");

  async function attachPage() {
    if (!getPage) return;
    setPageError(null);
    const p = await getPage().catch(() => null);
    if (p) setPage(p);
    else setPageError("Nu pot citi pagina asta.");
  }

  return (
    <LinkContext.Provider value={{ appUrl: appUrl.replace(/\/$/, ""), newTab }}>
      <div
        className="relative flex h-full min-h-0 flex-col bg-[var(--color-canvas)]"
        onDragEnter={(e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          setDragDepth((n) => n + 1);
        }}
        onDragOver={(e) => {
          if (hasFiles(e)) e.preventDefault();
        }}
        onDragLeave={(e) => {
          if (hasFiles(e)) setDragDepth((n) => Math.max(0, n - 1));
        }}
        onDrop={(e) => {
          if (!hasFiles(e)) return;
          e.preventDefault();
          setDragDepth(0);
          files.add([...e.dataTransfer.files]);
        }}
      >
        {dragDepth > 0 && (
          <div className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-[var(--radius-lg)] border-2 border-dashed border-[var(--color-brand-400)] bg-[var(--color-brand-50)]/90 text-sm font-medium text-[var(--color-brand-800)]">
            Lasă fișierul aici
          </div>
        )}
        <header className="flex items-center gap-2 border-b border-[var(--color-ink-100)] bg-[var(--color-surface)] px-3 py-2">
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--color-ink-900)]">{chat.title ?? "Agent Vali"}</h2>
          {chat.hasAnswer && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                chat.reset();
                inputRef.current?.focus();
              }}
            >
              <Plus className="size-4" aria-hidden />
              Conversație nouă
            </Button>
          )}
          {headerEnd}
        </header>

        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-4" aria-live="polite">
          {chat.loading ? (
            <p className="text-sm text-[var(--color-ink-500)]">Se încarcă conversația…</p>
          ) : chat.messages.length === 0 ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-[var(--color-ink-700)]">Întreabă-mă de sarcini, oportunități sau lead-uri.</p>
              <ul className="flex flex-col gap-2">
                {suggestions.map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => void submit(s)}
                      className="w-full rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 py-2 text-left text-sm text-[var(--color-ink-900)] transition-colors hover:border-[var(--color-brand-400)] hover:bg-[var(--color-brand-50)]"
                    >
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ol className="flex flex-col gap-4">
              {chat.messages.map((m) => (
                <li key={m.id} className={cn("flex flex-col gap-2 [&>*]:shrink-0", m.role === "user" ? "items-end" : "items-stretch")}>
                  {m.role === "user" ? (
                    <UserBubble parts={m.parts} />
                  ) : m.parts.length === 0 ? (
                    <p className="text-sm text-[var(--color-ink-500)]">…</p>
                  ) : (
                    (() => {
                      const tools = m.parts.filter((p) => p.type === "tool");
                      // Card-only replies: the cards are the answer, the one-line text stays for screen readers. Not when no card is shown.
                      const cardOnly = messageDisplay(m) === "card" && tools.some((p) => shows.get(p.id) === "card");
                      return [...m.parts.map((p, i) => (
                        <Fragment key={p.type === "tool" ? p.id : i}>
                          {p.type === "tool" && shows.get(p.id) !== "card" ? (
                            shows.has(p.id) && <LookupRow part={p} />
                          ) : p.type === "tool" ? (
                            <ToolPart part={p} onReview={review.show} disabled={chat.busy} />
                          ) : p.type === "text" ? (
                            <AssistantText text={p.text} hidden={cardOnly} />
                          ) : null}
                        </Fragment>
                      )), <Fragment key="previews">{stepPreviews?.(tools)}</Fragment>, m.id === lastId && <StepLine key="step" parts={m.parts} busy={chat.busy} />];
                    })()
                  )}
                </li>
              ))}
            </ol>
          )}
          {/* Kept in view at the bottom of the list. */}
          <WaitingBar count={chat.pending} onReview={review.show} disabled={chat.busy} className="sticky bottom-0 mt-3 shadow-[var(--shadow-sm)]" />
          {chat.error && (
            <p role="alert" className="mt-3 rounded-[var(--radius-md)] bg-[var(--color-danger-tint)] px-3 py-2 text-sm text-[var(--color-danger)]">
              {chat.error}
            </p>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit(input);
          }}
          className="flex flex-col gap-2 border-t border-[var(--color-ink-100)] bg-[var(--color-surface)] p-3"
        >
          {files.items.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Fișiere atașate">
              {files.items.map((a) => (
                <li key={a.key}>
                  <AttachmentChip a={a} onRemove={() => files.remove(a.key)} />
                </li>
              ))}
            </ul>
          )}
          {screen && (
            <div className="flex flex-wrap items-center gap-2">
              <span
                title="Asistentul știe ce ai deschis în aplicație: lista de leaduri sau leadul"
                className="inline-flex max-w-full items-center gap-1 rounded-[var(--radius-pill)] bg-[var(--color-ink-50)] py-0.5 pr-1 pl-2 text-xs text-[var(--color-ink-700)]"
              >
                <Eye className="size-3 shrink-0" aria-hidden />
                <span className="truncate">Pe ecran: {screenLabel(screen.screen)}</span>
                <button type="button" onClick={() => publishScreen(null)} aria-label="Nu trimite ce e pe ecran" className="grid size-5 place-items-center rounded-full hover:bg-[var(--color-ink-100)]">
                  <X className="size-3" aria-hidden />
                </button>
              </span>
            </div>
          )}
          {(page || getPage) && (
            <div className="flex flex-wrap items-center gap-2">
              {page ? (
                <span className="inline-flex max-w-full items-center gap-1 rounded-[var(--radius-pill)] bg-[var(--color-brand-50)] py-0.5 pr-1 pl-2 text-xs text-[var(--color-brand-800)]">
                  <FileText className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{page.title || page.url}</span>
                  <button type="button" onClick={() => setPage(null)} aria-label="Scoate pagina" className="grid size-5 place-items-center rounded-full hover:bg-[var(--color-brand-100)]">
                    <X className="size-3" aria-hidden />
                  </button>
                </span>
              ) : (
                <button type="button" onClick={() => void attachPage()} className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--color-ink-200)] px-2 py-0.5 text-xs text-[var(--color-ink-700)] hover:border-[var(--color-brand-400)]">
                  <FileText className="size-3" aria-hidden />
                  Folosește pagina
                </button>
              )}
              {pageError && <span className="text-xs text-[var(--color-danger)]">{pageError}</span>}
            </div>
          )}
          <div className="flex items-end gap-2">
            <input
              ref={pickRef}
              type="file"
              multiple
              accept={ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-label="Fișierele de atașat"
              onChange={(e) => {
                if (e.target.files?.length) files.add([...e.target.files]);
                e.target.value = "";
              }}
            />
            <Button type="button" variant="ghost" onClick={() => pickRef.current?.click()} aria-label="Atașează fișiere" title="Atașează fișiere (sau lipește cu Ctrl+V)">
              <Paperclip className="size-4" aria-hidden />
            </Button>
            <label className="min-w-0 flex-1">
              <span className="sr-only">Mesaj</span>
              <textarea
                ref={inputRef}
                value={input}
                autoFocus={autoFocus}
                onChange={(e) => setInput(e.target.value)}
                onPaste={onPaste}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void submit(input);
                  }
                }}
                rows={1}
                maxLength={4000}
                placeholder={chat.waiting ? "Un mesaj nou renunță la ce așteaptă confirmarea…" : "Scrie un mesaj…"}
                className="field-sizing-content max-h-40 min-h-10 w-full resize-none rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink-900)] focus:border-[var(--color-brand-500)] focus:outline-none"
              />
            </label>
            {chat.busy ? (
              <Button type="button" variant="secondary" onClick={chat.stop} aria-label="Oprește">
                <Square className="size-4" aria-hidden />
              </Button>
            ) : (
              <Button type="submit" variant="primary" disabled={!canSend(input)} aria-label={files.uploading ? "Se încarcă fișierele" : "Trimite"}>
                <ArrowUp className="size-4" aria-hidden />
              </Button>
            )}
          </div>
          <ModelPicker disabled={chat.busy} />
        </form>
        {review.open && <ConfirmPopup chat={chat} onClose={review.close} />}
      </div>
    </LinkContext.Provider>
  );
}

function UserBubble({ parts }: { parts: Part[] }) {
  return (
    <div className="flex max-w-[85%] flex-col items-end gap-1">
      {parts.map((p, i) =>
        p.type === "file" ? (
          <span key={i} className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink-700)]">
            <KindIcon kind={p.kind} />
            <span className="truncate">{p.name}</span>
            <span className="shrink-0 text-[var(--color-ink-500)]">{formatFileSize(p.size)}</span>
          </span>
        ) : p.type === "page" ? (
          <span key={i} className="inline-flex max-w-full items-center gap-1 text-xs text-[var(--color-ink-500)]">
            <FileText className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{p.title || p.url}</span>
          </span>
        ) : p.type === "text" ? (
          <p key={i} className="whitespace-pre-wrap rounded-[var(--radius-lg)] bg-[var(--color-brand-500)] px-3 py-2 text-sm text-white">
            {p.text}
          </p>
        ) : null,
      )}
    </div>
  );
}

/** Plain text; only links to the app itself are clickable (links.ts). The cards carry the structure. */
function AssistantText({ text, hidden }: { text: string; hidden?: boolean }) {
  const { appUrl } = useContext(LinkContext);
  const parts = text.split(/(https?:\/\/[^\s)]+)/g);
  return (
    <p className={hidden ? "sr-only" : "whitespace-pre-wrap text-sm leading-relaxed text-[var(--color-ink-900)]"}>
      {parts.map((part, i) =>
        isAppLink(part, appUrl) ? (
          <a key={i} href={part} target="_blank" rel="noreferrer" className="break-all text-[var(--color-brand-700)] underline">
            {part}
          </a>
        ) : (
          <Fragment key={i}>{part.replace(/\*\*(.+?)\*\*/g, "$1")}</Fragment>
        ),
      )}
    </p>
  );
}

function KindIcon({ kind }: { kind: ChatFileKind | undefined }) {
  const Icon = kind === "image" ? FileImage : kind === "xlsx" ? FileSpreadsheet : FileText;
  return <Icon className="size-3.5 shrink-0 text-[var(--color-ink-500)]" aria-hidden />;
}

/** A file in the box: a picture's preview, the name and size, uploading, or why it was refused. */
function AttachmentChip({ a, onRemove }: { a: Attachment; onRemove: () => void }) {
  const failed = a.state === "error";
  return (
    <span
      className={cn(
        "inline-flex max-w-[16rem] items-center gap-1.5 rounded-[var(--radius-md)] border py-1 pr-1 pl-1.5 text-xs",
        failed ? "border-[var(--color-danger)] bg-[var(--color-danger-tint)] text-[var(--color-danger)]" : "border-[var(--color-ink-200)] bg-[var(--color-surface)] text-[var(--color-ink-700)]",
      )}
      title={failed ? a.error : a.name}
    >
      {a.preview && !failed ? (
        <img src={a.preview} alt="" className="size-6 shrink-0 rounded-[var(--radius-sm)] object-cover" />
      ) : a.state === "uploading" ? (
        <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
      ) : (
        <KindIcon kind={a.file?.kind} />
      )}
      <span className="flex min-w-0 flex-col">
        <span className="truncate">{a.name}</span>
        <span className={cn("truncate", failed ? "" : "text-[var(--color-ink-500)]")}>{failed ? a.error : a.state === "uploading" ? "Se încarcă…" : formatFileSize(a.size)}</span>
      </span>
      <button type="button" onClick={onRemove} aria-label={`Scoate ${a.name}`} className="grid size-5 shrink-0 place-items-center rounded-full hover:bg-[var(--color-ink-100)]">
        <X className="size-3" aria-hidden />
      </button>
    </span>
  );
}
