import type { ChatModel } from "@agent-vali/core/chat_models";
/**
 * The /api/ai wire format, shared by the route and the chat UI. One JSON
 * object per line (NDJSON). Keys are short because text deltas are frequent.
 */

import type { AskScope } from "@agent-vali/core/ask_scope";
import type { ScreenContext } from "@agent-vali/core/screen_context";

export type { AskScope, ScreenContext };

export type PageContext = { url: string; title: string; text: string };

export type Decision = { id: string; approve: boolean };

/** A new message (text, files or both), or the answers to the confirm cards (no text). `files`: ids from /api/ai/files. */
export type ChatRequest = {
  threadId?: string; text?: string; page?: PageContext; files?: string[]; decisions?: Decision[]; focus?: string | null; scope?: AskScope;
  /** The picker's model and effort (model-picker.tsx); the route's default when missing. */
  model?: ChatModel;
  /** What's on screen in the app (screen.ts): the open lead list or lead. New messages only. */
  screen?: ScreenContext;
};

/** A file uploaded through /api/ai/files, ready to go with a message. */
export type SentFile = { id: string; name: string; kind: "image" | "pdf" | "xlsx" | "text"; size: number; pages: number | null };

/** The opportunity picked in the chat ("Alege"), as the server confirmed it. */
export type FocusDeal = { id: string; name: string; client: string | null; stage: string };

export type ChatEvent =
  | { t: "thread"; id: string; isNew: boolean }
  | { t: "text"; d: string }
  | { t: "tool"; id: string; name: string; /** The opportunity its input names. */ dealId?: string; /** What it is doing, from its input ("Caut firme în Brăila…"), for the status line. */ label?: string }
  | { t: "result"; id: string; name: string; ok: boolean; data?: unknown; error?: string; /** For the model only: not shown. */ quiet?: boolean }
  /** A write tool waiting for the user: Confirmă / Renunță. The turn ends after these. */
  | { t: "confirm"; id: string; name: string; summary: string; lines: string[]; /** The popup's title, instead of "Confirmi? <summary>". */ question?: string; /** For the host app to draw in the popup (CardActions.confirmPreview). */ preview?: unknown }
  | { t: "title"; title: string }
  | { t: "focus"; deal: FocusDeal | null }
  | { t: "error"; message: string }
  | { t: "done" };

/** GET /api/ai: the caller's conversations. */
export type ThreadSummary = { id: string; title: string; updatedAt: number };

/** GET /api/ai?threadId=…: stored messages, content is the Anthropic blocks as JSON. */
export type StoredThread = {
  id: string;
  title: string;
  messages: Array<{ id: string; role: "user" | "assistant"; content: string; /** What the popup said about each change asked for in it. */ steps?: Array<{ id: string; summary: string }> }>;
  /** Confirm cards still waiting. */
  pending?: Array<{ id: string; name: string; summary: string; lines: string[]; question?: string; preview?: unknown }>;
  focus?: FocusDeal | null;
};
