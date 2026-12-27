import { Fragment, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowUp, Check, ChevronRight, FileImage, FileSpreadsheet, FileText, Loader2, Paperclip, Plus, Square, X } from "lucide-react";
import { Button, cn, PopupDialog } from "@agent-vali/ui";
import { CHAT_EFFORTS, CHAT_TIERS, DEFAULT_CHAT_MODEL, DEFAULT_EFFORT, isChatEffort, isChatTier, type ChatEffort, type ChatModel, type ChatTier } from "@core/chat_models";
import { useI18n, type Bi } from "../../i18n";
import { FALLBACK, FILE_SCRIPT, pickScript, SCRIPTS, SUGGESTED, type Script, type ToolStep, type WriteStep } from "../../data/assistant";
import { ChatCard } from "./cards";

/**
 * The assistant chat, laid out like the app's (header, message list, tool rows, cards,
 * the waiting bar, the composer and the confirmation popup). The answers are scripted:
 * nothing is sent anywhere.
 */

export type FilePart = { name: string; size: number };

export type AssistantPart =
  | { type: "tool"; id: string; step: ToolStep; state: "running" | "done" }
  | { type: "write"; id: string; step: WriteStep; state: "running" | "confirm" | "done" | "declined" }
  | { type: "text"; text: Bi; hidden?: boolean };

export type Msg = { id: string; role: "user"; text: Bi; files: FilePart[] } | { id: string; role: "assistant"; parts: AssistantPart[] };

export type Thread = { id: string; title: Bi | null; messages: Msg[] };

let seq = 0;
export const newId = (p: string) => `${p}${++seq}`;

/** A script's answer as it ends: every tool done, and the change confirmed, declined or waiting. */
export function finishedParts(s: Script, write: "approve" | "decline" | "wait" = "approve"): AssistantPart[] {
  const parts: AssistantPart[] = s.tools.map((step) => ({ type: "tool", id: newId("p"), step, state: "done" }));
  parts.push({ type: "text", text: s.text, hidden: s.cardOnly });
  if (s.write) {
    parts.push({ type: "write", id: newId("p"), step: s.write, state: write === "approve" ? "done" : write === "decline" ? "declined" : "confirm" });
    if (write === "approve") parts.push({ type: "text", text: s.write.after });
  }
  return parts;
}

export const pendingIn = (messages: Msg[]) => messages.reduce((n, m) => n + (m.role === "assistant" ? m.parts.filter((p) => p.type === "write" && p.state === "confirm").length : 0), 0);

const TIER: Record<ChatTier, { label: Bi; hint: Bi }> = {
  haiku: { label: { en: "Fast", ro: "Rapid" }, hint: { en: "Haiku · the cheapest", ro: "Haiku · cel mai ieftin" } },
  sonnet: { label: { en: "Balanced", ro: "Echilibrat" }, hint: { en: "Sonnet · default", ro: "Sonnet · implicit" } },
  opus: { label: { en: "Careful", ro: "Atent" }, hint: { en: "Opus · the most expensive", ro: "Opus · cel mai scump" } },
};
const EFFORT: Record<ChatEffort, Bi> = {
  low: { en: "Low effort", ro: "Efort redus" },
  medium: { en: "Medium effort", ro: "Efort mediu" },
  high: { en: "High effort", ro: "Efort ridicat" },
};

const SELECT =
  "h-7 rounded-[var(--radius-sm)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-1.5 text-xs text-[var(--color-ink-700)] focus:border-[var(--color-brand-500)] focus:outline-none disabled:opacity-60";

/** Model and effort for the next messages. In the demo the pick changes nothing. */
function ModelPicker({ disabled }: { disabled?: boolean }) {
  const { t } = useI18n();
  const [model, setModel] = useState<ChatModel>(DEFAULT_CHAT_MODEL);
  return (
    <div className="flex items-center gap-1.5">
      <select
        aria-label={t({ en: "Model", ro: "Model" })}
        title={t(TIER[model.tier].hint)}
        className={SELECT}
        value={model.tier}
        disabled={disabled}
        onChange={(e) => {
          const tier = e.target.value;
          if (isChatTier(tier)) setModel({ tier, effort: DEFAULT_EFFORT[tier] });
        }}
      >
        {CHAT_TIERS.map((x) => (
          <option key={x} value={x} title={t(TIER[x].hint)}>
            {t(TIER[x].label)}
          </option>
        ))}
      </select>
      <select
        aria-label={t({ en: "Effort", ro: "Efort" })}
        className={SELECT}
        value={model.effort}
        disabled={disabled}
        onChange={(e) => {
          const effort = e.target.value;
          if (isChatEffort(effort)) setModel({ ...model, effort });
        }}
      >
        {CHAT_EFFORTS.map((x) => (
          <option key={x} value={x}>
            {t(EFFORT[x])}
          </option>
        ))}
      </select>
    </div>
  );
}

const sizeText = (bytes: number) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

function KindIcon({ name }: { name: string }) {
  const Icon = /\.(png|jpe?g|webp|gif)$/i.test(name) ? FileImage : /\.(xlsx?|csv)$/i.test(name) ? FileSpreadsheet : FileText;
  return <Icon className="size-3.5 shrink-0 text-[var(--color-ink-500)]" aria-hidden />;
}

type Props = {
  thread: Thread;
  onChange: (update: (th: Thread) => Thread) => void;
  /** Starts a fresh conversation. */
  onNew: () => void;
  /** Opens the popup when the conversation is opened from "To confirm". */
  reviewOnOpen?: boolean;
};

export function AssistantChat({ thread, onChange, onNew, reviewOnOpen }: Props) {
  const { t } = useI18n();
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<Array<FilePart & { key: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(!!reviewOnOpen);
  const timers = useRef<number[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const pending = pendingIn(thread.messages);
  const hasAnswer = thread.messages.some((m) => m.role === "assistant");

  useEffect(() => () => timers.current.forEach((x) => window.clearTimeout(x)), []);

  // Follow the answer as it comes, unless the user scrolled up to read.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 160) el.scrollTop = el.scrollHeight;
  }, [thread.messages]);

  const later = (ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  /** Changes one answer's parts. */
  const patch = (aid: string, fn: (parts: AssistantPart[]) => AssistantPart[]) =>
    onChange((th) => ({ ...th, messages: th.messages.map((m) => (m.id === aid && m.role === "assistant" ? { ...m, parts: fn(m.parts) } : m)) }));

  function run(script: Script | null, aid: string) {
    let at = 350;
    if (!script) {
      later(at + 300, () => {
        patch(aid, (p) => [...p, { type: "text", text: FALLBACK }]);
        setBusy(false);
      });
      return;
    }
    for (const step of script.tools) {
      const id = newId("p");
      later(at, () => patch(aid, (p) => [...p, { type: "tool", id, step, state: "running" }]));
      at += 900 + Math.round(Math.random() * 500);
      later(at, () => patch(aid, (p) => p.map((x) => (x.type === "tool" && x.id === id ? { ...x, state: "done" } : x))));
    }
    later(at + 150, () => patch(aid, (p) => [...p, { type: "text", text: script.text, hidden: script.cardOnly }]));
    const w = script.write;
    if (w) {
      const id = newId("p");
      later(at + 400, () => patch(aid, (p) => [...p, { type: "write", id, step: w, state: "running" }]));
      later(at + 1_300, () => {
        patch(aid, (p) => p.map((x) => (x.type === "write" && x.id === id ? { ...x, state: "confirm" } : x)));
        setBusy(false);
        // The popup opens by itself when an answer that asks for a confirmation ends.
        setReview(true);
      });
    } else later(at + 200, () => setBusy(false));
  }

  function submit(text: string, script?: Script) {
    const sent = files;
    if ((!text.trim() && !sent.length) || busy) return;
    setInput("");
    setFiles([]);
    const uid = newId("m");
    const aid = newId("m");
    const bi = script ? script.q : { en: text, ro: text };
    const picked = sent.length ? FILE_SCRIPT : (script ?? pickScript(text));
    // A new message drops what waited for a confirmation, like in the app.
    onChange((th) => ({
      ...th,
      title: th.title ?? (bi.en || bi.ro ? bi : { en: "Files", ro: "Fișiere" }),
      messages: [
        ...th.messages.map((m) => (m.role === "assistant" ? { ...m, parts: m.parts.map((p) => (p.type === "write" && p.state === "confirm" ? { ...p, state: "declined" as const } : p)) } : m)),
        { id: uid, role: "user", text: bi, files: sent.map(({ name, size }) => ({ name, size })) },
        { id: aid, role: "assistant", parts: [] },
      ],
    }));
    setBusy(true);
    run(picked, aid);
    inputRef.current?.focus();
  }

  function stop() {
    timers.current.forEach((x) => window.clearTimeout(x));
    timers.current = [];
    onChange((th) => {
      const last = th.messages.at(-1);
      if (!last || last.role !== "assistant") return th;
      const parts = last.parts.filter((p) => !(p.type === "tool" && p.state === "running") && !(p.type === "write" && p.state === "running"));
      return { ...th, messages: [...th.messages.slice(0, -1), { ...last, parts: [...parts, { type: "text", text: { en: "Stopped.", ro: "Oprit." } }] }] };
    });
    setBusy(false);
  }

  function decide(id: string, approve: boolean) {
    onChange((th) => ({
      ...th,
      messages: th.messages.map((m) => {
        if (m.role !== "assistant" || !m.parts.some((p) => p.type === "write" && p.id === id)) return m;
        const parts: AssistantPart[] = m.parts.map((p) => (p.type === "write" && p.id === id ? { ...p, state: approve ? "done" : "declined" } : p));
        const w = m.parts.find((p): p is Extract<AssistantPart, { type: "write" }> => p.type === "write" && p.id === id)!.step;
        return { ...m, parts: [...parts, { type: "text", text: approve ? w.after : { en: "OK, nothing was sent.", ro: "Bine, nu am trimis nimic." } }] };
      }),
    }));
  }

  const waiting = thread.messages.flatMap((m) => (m.role === "assistant" ? m.parts.filter((p): p is Extract<AssistantPart, { type: "write" }> => p.type === "write" && p.state === "confirm") : []));
  const last = thread.messages.at(-1);
  const lastPart = last?.role === "assistant" ? last.parts.at(-1) : undefined;
  const step = busy && lastPart && (lastPart.type === "tool" || lastPart.type === "write") && lastPart.state === "running" ? lastPart.step.running : null;

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-[var(--color-canvas)]">
      <header className="flex items-center gap-2 border-b border-[var(--color-ink-100)] bg-[var(--color-surface)] px-3 py-2">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--color-ink-900)]">{thread.title ? t(thread.title) : "Agent Vali"}</h2>
        {hasAnswer && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              stop();
              onNew();
            }}
          >
            <Plus className="size-4" aria-hidden />
            {t({ en: "New conversation", ro: "Conversație nouă" })}
          </Button>
        )}
      </header>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-4" aria-live="polite">
        {thread.messages.length === 0 ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-[var(--color-ink-700)]">{t({ en: "Ask me about tasks, opportunities or leads.", ro: "Întreabă-mă de sarcini, oportunități sau lead-uri." })}</p>
            <ul className="flex flex-col gap-2">
              {SUGGESTED.map((id) => SCRIPTS.find((s) => s.id === id)!).map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => submit(t(s.q), s)}
                    className="w-full rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 py-2 text-left text-sm text-[var(--color-ink-900)] transition-colors hover:border-[var(--color-brand-400)] hover:bg-[var(--color-brand-50)]"
                  >
                    {t(s.q)}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol className="flex flex-col gap-4">
            {thread.messages.map((m) => (
              <li key={m.id} className={cn("flex flex-col gap-2 [&>*]:shrink-0", m.role === "user" ? "items-end" : "items-stretch")}>
                {m.role === "user" ? (
                  <UserBubble text={t(m.text)} files={m.files} />
                ) : m.parts.length === 0 ? (
                  <p className="text-sm text-[var(--color-ink-500)]">…</p>
                ) : (
                  m.parts.map((p, i) => (
                    <Fragment key={p.type === "text" ? `t${i}` : p.id}>
                      <PartView part={p} onReview={() => setReview(true)} disabled={busy} />
                    </Fragment>
                  ))
                )}
              </li>
            ))}
          </ol>
        )}
        {step ? <StepLine text={t(step)} /> : null}
        {/* Kept in view at the bottom of the list. */}
        {pending > 0 && (
          <div className="sticky bottom-0 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-warn)] bg-[var(--color-warn-tint)] px-3 py-2 shadow-[var(--shadow-sm)]">
            <p className="text-xs font-medium text-[var(--color-ink-700)]">
              {pending === 1
                ? t({ en: "One change is waiting for confirmation", ro: "O modificare așteaptă confirmarea" })
                : t({ en: `${pending} changes are waiting for confirmation`, ro: `${pending} modificări așteaptă confirmarea` })}
            </p>
            <Button size="sm" disabled={busy} onClick={() => setReview(true)}>
              {t({ en: "View", ro: "Vezi" })}
            </Button>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
        className="flex flex-col gap-2 border-t border-[var(--color-ink-100)] bg-[var(--color-surface)] p-3"
      >
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label={t({ en: "Attached files", ro: "Fișiere atașate" })}>
            {files.map((f) => (
              <li key={f.key}>
                <span className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] py-1 pr-1 pl-1.5 text-xs text-[var(--color-ink-700)]" title={f.name}>
                  <KindIcon name={f.name} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate">{f.name}</span>
                    <span className="truncate text-[var(--color-ink-500)]">{sizeText(f.size)}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setFiles((all) => all.filter((x) => x.key !== f.key))}
                    aria-label={`${t({ en: "Remove", ro: "Scoate" })} ${f.name}`}
                    className="grid size-5 shrink-0 place-items-center rounded-full hover:bg-[var(--color-ink-100)]"
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <input
            ref={pickRef}
            type="file"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-label={t({ en: "Files to attach", ro: "Fișierele de atașat" })}
            onChange={(e) => {
              const list = [...(e.target.files ?? [])];
              // Only the name and size: the demo never reads or uploads a file.
              if (list.length) setFiles((all) => [...all, ...list.map((f) => ({ key: newId("f"), name: f.name, size: f.size }))]);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="ghost"
            onClick={() => pickRef.current?.click()}
            aria-label={t({ en: "Attach files", ro: "Atașează fișiere" })}
            title={t({ en: "Attach files (or paste with Ctrl+V)", ro: "Atașează fișiere (sau lipește cu Ctrl+V)" })}
          >
            <Paperclip className="size-4" aria-hidden />
          </Button>
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t({ en: "Message", ro: "Mesaj" })}</span>
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit(input);
                }
              }}
              rows={1}
              maxLength={4000}
              placeholder={
                pending ? t({ en: "A new message drops what waits for confirmation…", ro: "Un mesaj nou renunță la ce așteaptă confirmarea…" }) : t({ en: "Write a message…", ro: "Scrie un mesaj…" })
              }
              className="field-sizing-content max-h-40 min-h-10 w-full resize-none rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-3 py-2 text-sm text-[var(--color-ink-900)] focus:border-[var(--color-brand-500)] focus:outline-none"
            />
          </label>
          {busy ? (
            <Button type="button" variant="secondary" onClick={stop} aria-label={t({ en: "Stop", ro: "Oprește" })}>
              <Square className="size-4" aria-hidden />
            </Button>
          ) : (
            <Button type="submit" variant="primary" disabled={!input.trim() && !files.length} aria-label={t({ en: "Send", ro: "Trimite" })}>
              <ArrowUp className="size-4" aria-hidden />
            </Button>
          )}
        </div>
        <ModelPicker disabled={busy} />
      </form>
      {review && waiting.length > 0 && !busy && <ConfirmPopup parts={waiting} onDecide={decide} onClose={() => setReview(false)} />}
    </div>
  );
}

function UserBubble({ text, files }: { text: string; files: FilePart[] }) {
  return (
    <div className="flex max-w-[85%] flex-col items-end gap-1">
      {files.map((f, i) => (
        <span key={i} className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-ink-200)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink-700)]">
          <KindIcon name={f.name} />
          <span className="truncate">{f.name}</span>
          <span className="shrink-0 text-[var(--color-ink-500)]">{sizeText(f.size)}</span>
        </span>
      ))}
      {text && <p className="whitespace-pre-wrap rounded-[var(--radius-lg)] bg-[var(--color-brand-500)] px-3 py-2 text-sm text-white">{text}</p>}
    </div>
  );
}

/** One line while the answer works: the current step's text. */
function StepLine({ text }: { text: string }) {
  return (
    <div role="status" className="mt-2 grid text-xs text-[var(--color-ink-500)]">
      <p key={text} className="flex items-center gap-2 transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none">
        <Loader2 className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />
        {text}
      </p>
    </div>
  );
}

function PartView({ part, onReview, disabled }: { part: AssistantPart; onReview: () => void; disabled: boolean }) {
  const { t } = useI18n();
  if (part.type === "text") return <p className={part.hidden ? "sr-only" : "whitespace-pre-wrap text-sm leading-relaxed text-[var(--color-ink-900)]"}>{t(part.text)}</p>;
  if (part.type === "tool") {
    if (part.state === "running" || part.step.show === "none" || !part.step.card) return null;
    if (part.step.show === "lookup") return <LookupRow step={part.step} />;
    return <ChatCard card={part.step.card} />;
  }
  if (part.state === "running") return null;
  if (part.state === "confirm") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-warn)] bg-[var(--color-warn-tint)] px-3 py-2">
        <p className="min-w-0 flex-1 text-xs break-words text-[var(--color-ink-900)]">
          <span className="font-medium">{t({ en: "Waiting for confirmation:", ro: "Așteaptă confirmarea:" })}</span> {t(part.step.summary)}
        </p>
        <Button size="sm" variant="secondary" disabled={disabled} onClick={onReview}>
          {t({ en: "View", ro: "Vezi" })}
        </Button>
      </div>
    );
  }
  if (part.state === "declined") {
    return (
      <p className="flex items-center gap-2 text-xs text-[var(--color-ink-500)]">
        <X className="size-3.5 shrink-0" aria-hidden />
        {t({ en: "Cancelled", ro: "Anulat" })}: {t(part.step.summary)}
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-ok-tint)] px-3 py-2 text-xs text-[var(--color-ok)]">
      <Check className="size-3.5 shrink-0" aria-hidden />
      {t({ en: "Done", ro: "Făcut" })}: {t(part.step.done)}
      {part.step.note && <span className="text-[var(--color-ink-500)]">· {t(part.step.note)}</span>}
    </p>
  );
}

/** A read the assistant made on the way: one line, the card behind it on a click. */
function LookupRow({ step }: { step: ToolStep }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <details className="group/row" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 text-xs text-[var(--color-ink-500)] hover:text-[var(--color-ink-900)] [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 shrink-0 transition-transform group-open/row:rotate-90 motion-reduce:transition-none" aria-hidden />
        {t({ en: "I checked", ro: "Am verificat" })} {t(step.looked ?? { en: "the data", ro: "datele" })}
      </summary>
      {open && step.card && (
        <div className="pt-1 pb-2">
          <ChatCard card={step.card} />
        </div>
      )}
    </details>
  );
}

/** Every change the assistant waits with, in one popup over the darkened app. Nothing runs until Confirm. */
function ConfirmPopup({ parts, onDecide, onClose }: { parts: Array<Extract<AssistantPart, { type: "write" }>>; onDecide: (id: string, approve: boolean) => void; onClose: () => void }) {
  const { t } = useI18n();
  const only = parts.length === 1 ? parts[0]! : null;
  const title = only ? t(only.step.question) : t({ en: `Confirm the ${parts.length} changes?`, ro: `Confirmi cele ${parts.length} modificări?` });
  const all = (approve: boolean) => parts.forEach((p) => onDecide(p.id, approve));
  return (
    <PopupDialog
      title={title}
      wide
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" className="mr-auto" onClick={onClose}>
            {t({ en: "Close, I'll answer later", ro: "Închide, răspund mai târziu" })}
          </Button>
          <Button variant="secondary" onClick={() => all(false)}>
            {only ? t({ en: "Cancel", ro: "Renunță" }) : t({ en: "Cancel all", ro: "Renunță la toate" })}
          </Button>
          <Button onClick={() => all(true)}>{only ? t({ en: "Confirm", ro: "Confirmă" }) : `${t({ en: "Confirm all", ro: "Confirmă toate" })} (${parts.length})`}</Button>
        </>
      }
    >
      {only ? (
        <Lines lines={only.step.lines} />
      ) : (
        <ul className="flex flex-col gap-3">
          {parts.map((p) => (
            <li key={p.id} className="rounded-[var(--radius-md)] border border-[var(--color-ink-200)] p-3">
              <h3 className="mb-1 font-semibold break-words text-[var(--color-ink-900)]">{t(p.step.question)}</h3>
              <Lines lines={p.step.lines} />
              <div className="mt-2 flex items-center justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => onDecide(p.id, false)}>
                  {t({ en: "Cancel", ro: "Renunță" })}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => onDecide(p.id, true)}>
                  {t({ en: "Confirm", ro: "Confirmă" })}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 flex items-start gap-2 text-xs text-[var(--color-ink-500)]">
        <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {t({ en: "Demo: nothing is sent; confirming only changes this screen.", ro: "Demo: nu se trimite nimic; confirmarea schimbă doar ecranul acesta." })}
      </p>
    </PopupDialog>
  );
}

function Lines({ lines }: { lines: Bi[] }) {
  const { t } = useI18n();
  return (
    <ul className="flex flex-col gap-1 text-sm text-[var(--color-ink-700)]">
      {lines.map((l, i) => (
        <li key={i} className="break-words">
          {t(l)}
        </li>
      ))}
    </ul>
  );
}
