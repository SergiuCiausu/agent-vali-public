import { describe, expect, it } from "vitest";
import { clampTurn, difficultyOf, isAiHiddenPath, percentile, type TurnRecord } from "./ai_turn";

const base: TurnRecord = {
  kind: "message", surface: "assistant", at: 1, totalMs: 1000, beginMs: 50, modelMs: 900, toolMs: 0, model: "claude-opus-5-5", tier: "smart", effort: "medium",
  steps: 1, stop: "end_turn", contextTokens: 5000, inputTokens: 5000, cacheWriteTokens: 0, cacheReadTokens: 0, outputTokens: 200, historyMessages: 0, promptChars: 20,
  attachments: { files: 0, pageChars: 0, screen: false, scope: false }, tools: [], toolErrors: 0, writesProposed: 0, writesApproved: 0, writesDeclined: 0,
  signals: [], tainted: false, preview: "Salut",
};
const tool = (n: number) => Array.from({ length: n }, (_, i) => ({ tool: `t${i}`, ms: 10, ok: true, step: 0 }));

describe("difficultyOf", () => {
  it("a one-step answer with no tools is simplu", () => {
    expect(difficultyOf(base)).toEqual({ difficulty: "simplu", score: 0 });
  });

  it("steps, tools and a proposed write make it mediu", () => {
    expect(difficultyOf({ ...base, steps: 2, tools: tool(1), writesProposed: 1 })).toEqual({ difficulty: "mediu", score: 4 });
  });

  it("caps tools at 6 and adds context, output, attachments and errors", () => {
    const r = difficultyOf({ ...base, steps: 3, tools: tool(20), contextTokens: 90_000, outputTokens: 2000, attachments: { ...base.attachments, files: 1 }, toolErrors: 1 });
    expect(r.score).toBe(2 + 6 + 2 + 1 + 1 + 1);
    expect(r.difficulty).toBe("complex");
  });
});

describe("clampTurn", () => {
  it("keeps numbers in range and cuts strings and lists", () => {
    const c = clampTurn({ ...base, totalMs: -5, modelMs: Number.NaN, preview: "x".repeat(1000), tools: tool(100), surface: "hacker" as never, stop: "whatever" as never });
    expect(c.totalMs).toBe(0);
    expect(c.modelMs).toBe(0);
    expect(c.preview).toHaveLength(160);
    expect(c.tools).toHaveLength(40);
    expect(c.surface).toBe("unknown");
    expect(c.stop).toBe("error");
  });
});

describe("percentile", () => {
  it("is nearest-rank and null on empty", () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([5, 1, 3], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95)).toBe(10);
  });
});

describe("isAiHiddenPath", () => {
  it("hides the monitor and its sub-paths only", () => {
    expect(isAiHiddenPath("/monitor-ai")).toBe(true);
    expect(isAiHiddenPath("/monitor-ai/x")).toBe(true);
    expect(isAiHiddenPath("/monitor-aix")).toBe(false);
    expect(isAiHiddenPath("/deals")).toBe(false);
  });
});
