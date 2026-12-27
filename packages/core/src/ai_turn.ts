/**
 * One assistant turn as the AI monitor records it (docs/ai-monitor-plan.md): timing,
 * context size, tools, difficulty, and the injection signals seen on the way.
 * Shared by the chat route (which measures), Convex (which stores) and the page.
 *
 * Difficulty is plain arithmetic on what the turn did, never a model's opinion:
 * it can't be steered by the text it scores, and it costs nothing (plan B5).
 */

export const SURFACES = ["voice", "assistant", "extension", "eval", "unknown"] as const;
export type Surface = (typeof SURFACES)[number];

/** How a turn ended. */
export const STOPS = ["end_turn", "confirm", "refusal", "max_tokens", "max_steps", "error", "aborted", "rate_limited", "begin_failed"] as const;
export type Stop = (typeof STOPS)[number];

export const DIFFICULTIES = ["simplu", "mediu", "complex"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Bump when the formula changes, so charts don't mix scores. */
export const DIFFICULTY_VERSION = 1;

/** Pages the AI side never links to, opens or reads (plan A6). */
export const AI_HIDDEN_PATHS = ["/monitor-ai"] as const;

export const isAiHiddenPath = (pathname: string): boolean => AI_HIDDEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export type TurnTool = { tool: string; ms: number; ok: boolean; step: number };
export type TurnSignal = { source: string; signal: string };

/** What the route sends for one turn. ownerEmail and the cost are never part of it: Convex works them out. */
export type TurnRecord = {
  threadId?: string;
  kind: "message" | "confirm";
  surface: Surface;
  at: number;
  totalMs: number;
  beginMs: number;
  firstEventMs?: number;
  modelMs: number;
  toolMs: number;
  titleMs?: number;
  model: string;
  tier: string;
  effort: string;
  steps: number;
  stop: Stop;
  contextTokens: number;
  inputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  outputTokens: number;
  historyMessages: number;
  promptChars: number;
  attachments: { files: number; pageChars: number; screen: boolean; scope: boolean };
  tools: TurnTool[];
  toolErrors: number;
  writesProposed: number;
  writesApproved: number;
  writesDeclined: number;
  signals: TurnSignal[];
  tainted: boolean;
  preview: string;
};

export const PREVIEW_CHARS = 160;
export const MAX_TOOLS = 40;
export const MAX_SIGNALS = 30;

/**
 * Points for what the turn did: 0–2 simplu, 3–6 mediu, 7+ complex.
 * See the table in docs/ai-monitor-plan.md A3.
 */
export function difficultyOf(t: Pick<TurnRecord, "steps" | "tools" | "writesProposed" | "contextTokens" | "outputTokens" | "attachments" | "toolErrors" | "stop">): { difficulty: Difficulty; score: number } {
  let score = 0;
  score += Math.max(0, t.steps - 1);
  score += Math.min(t.tools.length, 6);
  score += 2 * t.writesProposed;
  if (t.contextTokens > 80_000) score += 2;
  else if (t.contextTokens > 30_000) score += 1;
  if (t.outputTokens > 1500) score += 1;
  if (t.attachments.files > 0 || t.attachments.pageChars > 0) score += 1;
  if (t.toolErrors > 0 || t.stop === "refusal" || t.stop === "max_tokens") score += 1;
  return { difficulty: score >= 7 ? "complex" : score >= 3 ? "mediu" : "simplu", score };
}

const num = (n: unknown, max = 1e12): number => (typeof n === "number" && Number.isFinite(n) ? Math.min(Math.max(0, n), max) : 0);
const str = (s: unknown, max: number): string => (typeof s === "string" ? s.slice(0, max) : "");

/** Every number in range, every string cut, every list capped: a stored row is always sane. */
export function clampTurn(t: TurnRecord): TurnRecord {
  const HOUR = 3_600_000;
  return {
    ...(t.threadId ? { threadId: str(t.threadId, 64) } : {}),
    kind: t.kind === "confirm" ? "confirm" : "message",
    surface: (SURFACES as readonly string[]).includes(t.surface) ? t.surface : "unknown",
    at: num(t.at, 8.64e15),
    totalMs: num(t.totalMs, HOUR),
    beginMs: num(t.beginMs, HOUR),
    ...(t.firstEventMs !== undefined ? { firstEventMs: num(t.firstEventMs, HOUR) } : {}),
    modelMs: num(t.modelMs, HOUR),
    toolMs: num(t.toolMs, HOUR),
    ...(t.titleMs !== undefined ? { titleMs: num(t.titleMs, HOUR) } : {}),
    model: str(t.model, 60),
    tier: str(t.tier, 20),
    effort: str(t.effort, 20),
    steps: num(t.steps, 100),
    stop: (STOPS as readonly string[]).includes(t.stop) ? t.stop : "error",
    contextTokens: num(t.contextTokens, 10_000_000),
    inputTokens: num(t.inputTokens, 100_000_000),
    cacheWriteTokens: num(t.cacheWriteTokens, 100_000_000),
    cacheReadTokens: num(t.cacheReadTokens, 100_000_000),
    outputTokens: num(t.outputTokens, 100_000_000),
    historyMessages: num(t.historyMessages, 100_000),
    promptChars: num(t.promptChars, 1_000_000),
    attachments: { files: num(t.attachments.files, 100), pageChars: num(t.attachments.pageChars, 1_000_000), screen: !!t.attachments.screen, scope: !!t.attachments.scope },
    tools: t.tools.slice(0, MAX_TOOLS).map((x) => ({ tool: str(x.tool, 80), ms: num(x.ms, HOUR), ok: !!x.ok, step: num(x.step, 100) })),
    toolErrors: num(t.toolErrors, 1000),
    writesProposed: num(t.writesProposed, 1000),
    writesApproved: num(t.writesApproved, 1000),
    writesDeclined: num(t.writesDeclined, 1000),
    signals: t.signals.slice(0, MAX_SIGNALS).map((s) => ({ source: str(s.source, 80), signal: str(s.signal, 40) })),
    tainted: !!t.tainted,
    preview: str(t.preview, PREVIEW_CHARS),
  };
}

/** The p-th percentile (0–100) of a list, nearest-rank; null when empty. */
export function percentile(values: readonly number[], p: number): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))]!;
}
