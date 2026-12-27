import { useCallback, useEffect, useRef, useState } from "react";
import { readChatModel } from "./model-picker";
import { SCOPE_START } from "@agent-vali/core/ask_scope";
import { dealIn } from "@agent-vali/core/tool_deal";
import { FILES_ONLY_TEXT, readFileTag, type ChatFileKind } from "@agent-vali/core/chat_files";
import { INTERRUPTED, STEP_NAMES } from "./steps";
import { currentScreen } from "./screen";
import { SCREEN_START } from "@agent-vali/core/screen_context";
import type { AskScope, ChatEvent, ChatRequest, Decision, FocusDeal, PageContext, SentFile, StoredThread } from "./protocol";

/**
 * confirm: a write waiting for the user. chosen: the user answered, the
 * request with all answers hasn't gone yet (several cards in one turn).
 * declined: the user said no.
 */
export type ToolPartState = {
  type: "tool";
  id: string;
  name: string;
  state: "running" | "done" | "error" | "confirm" | "chosen" | "declined";
  data?: unknown;
  error?: string;
  /** An error meant for the model (it was told what to call instead): never shown. */
  quiet?: boolean;
  summary?: string;
  /** The popup's title, instead of "Confirmi? <summary>". */
  question?: string;
  lines?: string[];
  /** For the host app to draw in the popup. */
  preview?: unknown;
  approve?: boolean;
  /** The opportunity the call names (its input), before there is a result. */
  dealId?: string;
  /** The status line's words for this call, from the server. Live only: a stored call is never running. */
  label?: string;
};
/** A file the user pasted or attached (docs/chat-files-plan.md). */
export type FilePart = { type: "file"; id: string; name: string; kind: ChatFileKind; size: number; pages: number | null };
export type Part = { type: "text"; text: string } | { type: "page"; title: string; url: string } | FilePart | ToolPartState;
export type UiMessage = { id: string; role: "user" | "assistant"; parts: Part[] };

export type ChatTransport = {
  /** e.g. "https://app.example.ro/api/ai" */
  endpoint: string;
  /** Extension: the Clerk session token. Web: omit, the cookie is sent. */
  getToken?: () => Promise<string | null>;
  /** Which client this is, for the AI monitor (packages/core/src/ai_turn.ts SURFACES). A label only. */
  surface?: "voice" | "assistant" | "extension";
};

/** Same text as the route's DECLINED: a stored "no" renders as declined, not as an error. */
const DECLINED = "Utilizatorul nu a confirmat; nu s-a făcut nimic.";

let seq = 0;
const nextId = () => `m${Date.now().toString(36)}${(++seq).toString(36)}`;

async function headers(t: ChatTransport): Promise<Record<string, string>> {
  const token = t.getToken ? await t.getToken() : null;
  return token ? { authorization: `Bearer ${token}` } : {};
}

async function errorFrom(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  if (body?.error) return body.error;
  if (res.status === 401) return "Conectează-te ca să folosești asistentul.";
  return "Asistentul nu răspunde acum. Încearcă din nou.";
}

/** Rebuilds the chat from stored Anthropic blocks: text, tool calls and their results. */
export function fromStored(thread: StoredThread): UiMessage[] {
  const out: UiMessage[] = [];
  const tools = new Map<string, ToolPartState>();
  for (const m of thread.messages) {
    let blocks: Array<Record<string, unknown>>;
    try {
      blocks = JSON.parse(m.content);
    } catch {
      continue;
    }
    if (m.role === "user") {
      for (const r of blocks.filter((b) => b.type === "tool_result")) {
        const part = tools.get(String(r.tool_use_id));
        if (!part) continue;
        let value: unknown = null;
        try {
          value = JSON.parse(String(r.content));
        } catch {
          value = r.content;
        }
        const error = (value as { error?: string })?.error ?? (typeof value === "string" ? value : "Eroare");
        if (r.is_error) Object.assign(part, error === DECLINED ? { state: "declined" } : { state: "error", error, ...((value as { quiet?: boolean } | null)?.quiet ? { quiet: true } : {}) });
        else {
          // A note for the model only (custom-tools.ts forModel), not something for the card.
          if (value && typeof value === "object" && "avertisment" in value) delete (value as { avertisment?: unknown }).avertisment;
          Object.assign(part, { state: "done", data: value });
        }
      }
      const typed = blocks.filter((b) => b.type === "text");
      if (!typed.length) continue;
      const parts: Part[] = [];
      for (const b of typed) {
        const text = String(b.text ?? "");
        // The opportunity's state, what a button was about and what's on screen, added for the model (convex/ai.ts begin): not something the user wrote.
        if (text.startsWith('<stare oportunitate="') || text.startsWith(SCOPE_START) || text.startsWith(SCREEN_START)) continue;
        const file = readFileTag(text);
        if (file) {
          parts.push({ type: "file", ...file });
          continue;
        }
        // Only files were sent: the text added for the model isn't the user's.
        if (text === FILES_ONLY_TEXT && parts.some((p) => p.type === "file")) continue;
        const page = /^<pagina url="([^"]*)" titlu="([^"]*)">/.exec(text);
        parts.push(page ? { type: "page", url: page[1] ?? "", title: page[2] ?? "" } : { type: "text", text });
      }
      out.push({ id: m.id, role: "user", parts });
      continue;
    }
    const parts: Part[] = [];
    for (const b of blocks) {
      if (b.type === "text" && typeof b.text === "string" && b.text) parts.push({ type: "text", text: b.text });
      if (b.type === "tool_use") {
        const part: ToolPartState = { type: "tool", id: String(b.id), name: String(b.name), state: "running" };
        const dealId = dealIn(part.name, b.input);
        if (dealId) part.dealId = dealId;
        const summary = m.steps?.find((s) => s.id === part.id)?.summary;
        if (summary) part.summary = summary;
        tools.set(part.id, part);
        parts.push(part);
      }
    }
    // Consecutive assistant turns (tool call, then answer) read as one reply.
    const last = out[out.length - 1];
    if (last?.role === "assistant") last.parts.push(...parts);
    else out.push({ id: m.id, role: "assistant", parts });
  }
  for (const p of thread.pending ?? []) {
    const part = tools.get(p.id);
    if (part && part.state === "running") Object.assign(part, { state: "confirm", summary: p.summary, lines: p.lines, question: p.question, preview: p.preview });
  }
  for (const p of tools.values()) if (p.state === "running") Object.assign(p, { state: "error", error: Object.hasOwn(STEP_NAMES, p.name) ? INTERRUPTED : "Întrerupt" });
  return out;
}

const mapTool = (all: UiMessage[], id: string, fn: (p: ToolPartState) => ToolPartState) =>
  all.map((m) => (m.parts.some((p) => p.type === "tool" && p.id === id) ? { ...m, parts: m.parts.map((p) => (p.type === "tool" && p.id === id ? fn(p) : p)) } : m));

/**
 * Chat state over /api/ai (NDJSON, see protocol.ts). Keeps one thread; pass
 * `threadId` to continue a stored one.
 */
export function useChat(transport: ChatTransport, initialThreadId?: string | null) {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [threadId, setThreadId] = useState<string | null>(initialThreadId ?? null);
  const [title, setTitle] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The opportunity picked in the chat; goes with every message so the server keeps it on the thread.
  const [focus, setFocus] = useState<FocusDeal | null>(null);
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const abort = useRef<AbortController | null>(null);
  const transportRef = useRef(transport);
  transportRef.current = transport;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const load = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const t = transportRef.current;
      const res = await fetch(`${t.endpoint}?threadId=${encodeURIComponent(id)}`, { headers: await headers(t), credentials: "include" });
      if (!res.ok) throw new Error(await errorFrom(res));
      const thread = (await res.json()) as StoredThread;
      setMessages(fromStored(thread));
      setTitle(thread.title);
      setThreadId(thread.id);
      setFocus(thread.focus ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Nu am putut încărca conversația.");
      setThreadId(null);
      setMessages([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialThreadId) void load(initialThreadId);
    // Only on mount: later thread changes come from send/reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Posts one request and applies the streamed events to a new assistant bubble. */
  const run = useCallback(async (body: ChatRequest, before: UiMessage[]) => {
    setError(null);
    setBusy(true);
    const answerId = nextId();
    setMessages((all) => [...all, ...before, { id: answerId, role: "assistant", parts: [] }]);
    const update = (fn: (m: UiMessage) => UiMessage) => setMessages((all) => all.map((m) => (m.id === answerId ? fn(m) : m)));

    const apply = (event: ChatEvent) => {
      switch (event.t) {
        case "thread":
          setThreadId(event.id);
          break;
        case "title":
          setTitle(event.title);
          break;
        case "focus":
          setFocus(event.deal);
          break;
        case "text":
          update((m) => {
            const last = m.parts[m.parts.length - 1];
            if (last?.type === "text") return { ...m, parts: [...m.parts.slice(0, -1), { type: "text", text: last.text + event.d }] };
            return { ...m, parts: [...m.parts, { type: "text", text: event.d }] };
          });
          break;
        case "tool":
          update((m) => ({ ...m, parts: [...m.parts, { type: "tool", id: event.id, name: event.name, state: "running", ...(event.dealId ? { dealId: event.dealId } : {}), ...(event.label ? { label: event.label } : {}) }] }));
          break;
        case "confirm":
          setMessages((all) => mapTool(all, event.id, (p) => ({ ...p, state: "confirm", summary: event.summary, lines: event.lines, question: event.question, preview: event.preview })));
          break;
        case "result":
          // A confirmed write's result lands on its card in an earlier bubble.
          setMessages((all) =>
            mapTool(all, event.id, (p) =>
              event.ok ? { ...p, state: "done", data: event.data } : event.error === DECLINED ? { ...p, state: "declined" } : { ...p, state: "error", error: event.error, ...(event.quiet ? { quiet: true } : {}) },
            ),
          );
          break;
        case "error":
          setError(event.message);
          break;
        case "done":
          break;
      }
    };

    const controller = new AbortController();
    abort.current = controller;
    try {
      const t = transportRef.current;
      const res = await fetch(t.endpoint, {
        method: "POST",
        headers: { "content-type": "application/json", ...(await headers(t)) },
        credentials: "include",
        body: JSON.stringify({ ...body, model: readChatModel(), ...(t.surface ? { surface: t.surface } : {}) }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error(await errorFrom(res));
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (line) apply(JSON.parse(line) as ChatEvent);
        }
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Asistentul nu răspunde acum.");
      return false;
    } finally {
      setBusy(false);
      abort.current = null;
      // Drop an empty answer bubble (error before any output).
      setMessages((all) => all.filter((m) => m.id !== answerId || m.parts.length > 0));
    }
    return true;
  }, []);

  const send = useCallback(
    async (text: string, page?: PageContext | null, scope?: AskScope, files?: readonly SentFile[]) => {
      const clean = text.trim();
      const sent = files ?? [];
      if ((!clean && !sent.length) || busy) return false;
      // New text declines the cards still waiting (the route does the same).
      setMessages((all) => all.map((m) => ({ ...m, parts: m.parts.map((p) => (p.type === "tool" && (p.state === "confirm" || p.state === "chosen") ? { ...p, state: "declined" } : p)) })));
      const userParts: Part[] = [
        ...(page ? [{ type: "page" as const, title: page.title, url: page.url }] : []),
        ...sent.map((f): FilePart => ({ type: "file", ...f })),
        ...(clean ? [{ type: "text" as const, text: clean }] : []),
      ];
      // What's on screen in the app (screen.ts), read now: the page may have changed since the chat opened.
      const screen = currentScreen();
      return await run(
        {
          ...(clean ? { text: clean } : {}),
          ...(threadId ? { threadId } : {}),
          ...(page ? { page } : {}),
          ...(sent.length ? { files: sent.map((f) => f.id) } : {}),
          focus: focusRef.current?.id ?? null,
          ...(scope ? { scope } : {}),
          ...(screen ? { screen } : {}),
        },
        [{ id: nextId(), role: "user", parts: userParts }],
      );
    },
    [busy, threadId, run],
  );

  /** Sends the decisions once no card of the turn is still waiting; `next` already has the user's choices. */
  const submit = useCallback(
    async (next: UiMessage[]) => {
      if (!threadId) return;
      setMessages(next);
      const tools = next.flatMap((m) => m.parts.filter((p): p is ToolPartState => p.type === "tool"));
      if (tools.some((p) => p.state === "confirm")) return;
      const chosen = tools.filter((p) => p.state === "chosen");
      const decisions: Decision[] = chosen.map((p) => ({ id: p.id, approve: !!p.approve }));
      setMessages((all) => all.map((m) => ({ ...m, parts: m.parts.map((p) => (p.type === "tool" && p.state === "chosen" ? { ...p, state: p.approve ? "running" : "declined" } : p)) })));
      // With the opportunity picked now: the server answers with the one it keeps, and the chip follows it.
      const ok = await run({ threadId, decisions, focus: focusRef.current?.id ?? null }, []);
      // The request failed before anything ran: show the cards again.
      if (!ok) {
        setMessages((all) =>
          all.map((m) => ({ ...m, parts: m.parts.map((p) => (p.type === "tool" && decisions.some((d) => d.id === p.id) && p.state !== "done" && p.state !== "error" ? { ...p, state: "confirm" } : p)) })),
        );
      }
    },
    [threadId, run],
  );

  /** The user's answers on some of the confirm cards. The request goes once every card of the turn is answered. */
  const decideMany = useCallback(
    async (decisions: readonly Decision[]) => {
      if (busy || !threadId) return;
      await submit(decisions.reduce((all, d) => mapTool(all, d.id, (p) => (p.state === "confirm" ? { ...p, state: "chosen", approve: d.approve } : p)), messagesRef.current));
    },
    [busy, threadId, submit],
  );
  const decide = useCallback((id: string, approve: boolean) => decideMany([{ id, approve }]), [decideMany]);

  /** The same answer on every card still waiting ("Confirmă toate"), sent at once. */
  const decideAll = useCallback(
    async (approve: boolean) => {
      if (busy || !threadId) return;
      await submit(
        messagesRef.current.map((m) => ({
          ...m,
          parts: m.parts.map((p) => (p.type === "tool" && p.state === "confirm" ? { ...p, state: "chosen" as const, approve } : p)),
        })),
      );
    },
    [busy, threadId, submit],
  );

  const stop = useCallback(() => abort.current?.abort(), []);
  const reset = useCallback(() => {
    abort.current?.abort();
    setMessages([]);
    setThreadId(null);
    setTitle(null);
    setError(null);
    setFocus(null);
  }, []);

  /** Confirm cards still waiting for the user. */
  const pending = messages.reduce((n, m) => n + m.parts.filter((p) => p.type === "tool" && p.state === "confirm").length, 0);
  const waiting = pending > 0;
  /** The assistant replied at least once (text, or a tool that didn't fail): a failed first message doesn't count. */
  const hasAnswer = messages.some(
    (m) => m.role === "assistant" && m.parts.some((p) => (p.type === "text" && p.text.trim() !== "") || (p.type === "tool" && p.state !== "error")),
  );

  return { messages, threadId, title, busy, loading, error, waiting, pending, hasAnswer, focus, setFocus, send, decide, decideMany, decideAll, stop, reset, load };
}
