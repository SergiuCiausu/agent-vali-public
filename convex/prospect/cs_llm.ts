"use node";
/**
 * Claude extraction calls for the contact-source waterfall. One JSON-in /
 * JSON-out helper, cached in `providerCache` (provider "llm") on a hash of
 * model + prompts so a re-run on the same page or search results is free.
 *
 * Model: Claude Haiku 5.5 by default (cheap bulk extraction, per plan.md 3.9).
 * Override with the CONTACT_SOURCES_MODEL Convex env var.
 *
 * Needs ANTHROPIC_API_KEY on the Convex deployment. Without it, `askJson`
 * returns null and callers fall back to regex-only extraction.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { ActionCtx } from "../_readOnly";
import { internal } from "../_generated/api";
import { meterFor } from "./cs_meter";
import { assertBudget, recordSpend } from "./_spendGuard";
import { llmCostUsd } from "../../packages/prospect/core/budget";
import { modelFor } from "./_models";

const DEFAULT_MODEL = "claude-haiku-5-5";
const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;

export function hasLlmKey(): boolean {
  const k = process.env.ANTHROPIC_API_KEY;
  return !!k && k.length > 10;
}

export function llmModel(): string {
  return process.env.CONTACT_SOURCES_MODEL || DEFAULT_MODEL;
}

// The model for this action's classification calls: the run's choice, else the
// saved default (scripts-simplify-plan.md, Part D). Resolved once per action.
const bound = new WeakMap<object, string>();

export async function bindLlmModel(ctx: ActionCtx, runChoice?: unknown): Promise<string> {
  const id = await modelFor(ctx, "contactSources", runChoice);
  bound.set(ctx, id);
  return id;
}

export async function contactSourcesModel(ctx: ActionCtx): Promise<string> {
  return bound.get(ctx) ?? bindLlmModel(ctx);
}

function hash(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = (Math.imul(h2, 31) + c) | 0;
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}:${s.length}`;
}

function extractJson(text: string): unknown {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fence?.[1] ?? text).trim();
  const starts = [body.indexOf("{"), body.indexOf("[")].filter(i => i >= 0);
  const start = starts.length ? Math.min(...starts) : 0;
  return JSON.parse(body.slice(start));
}

let client: Anthropic | null = null;

/**
 * Ask for a JSON answer. Returns null when no API key is configured, the
 * model refuses, or the answer isn't parseable JSON — the waterfall then
 * skips the AI step for this source instead of failing the whole run.
 */
export async function askJson<T>(
  ctx: ActionCtx,
  // cache: false keeps the answer out of providerCache, for personal data that has to be deletable.
  // accept: an answer it rejects is returned but never cached, and a cached one it rejects is ignored,
  // so a caller that retries after a failed check gets a fresh answer.
  opts: { system: string; user: string; maxTokens?: number; model?: string; effort?: "low" | "medium" | "high"; cache?: boolean; accept?: (value: unknown) => boolean },
): Promise<{ value: T; cached: boolean } | null> {
  if (!hasLlmKey()) return null;
  const model = opts.model ?? (await contactSourcesModel(ctx));
  const key = hash(`${model}\n${opts.system}\n${opts.user}`);
  const useCache = opts.cache !== false;

  if (useCache) {
    const row = await ctx.runQuery(internal.prospect.providerCache.getInternal, { provider: "llm", key });
    if (row && Date.now() - row.fetchedAt <= CACHE_TTL_MS && (!opts.accept || opts.accept(row.value))) {
      meterFor(ctx).llmCached++;
      return { value: row.value as T, cached: true };
    }
  }

  // Daily cap (pipeline-50-plan.md, #47): over it, the run stops here with the reason.
  await assertBudget(ctx, "claude");
  client ??= new Anthropic();
  let response: Anthropic.Message;
  try {
    response = await client.messages.create({
      model,
      max_tokens: opts.maxTokens ?? 4000,
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
      // Extraction doesn't need deep reasoning; keep thinking cheap.
      ...({ output_config: { effort: opts.effort ?? "low" } } as object),
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.InternalServerError) {
      // The SDK already retried twice; give up on this step only.
      return null;
    }
    throw err;
  }

  const m = meterFor(ctx);
  m.llmCalls++;
  m.inputTokens += response.usage.input_tokens;
  m.outputTokens += response.usage.output_tokens;
  await recordSpend(ctx, "claude", llmCostUsd(model, response.usage.input_tokens, response.usage.output_tokens), { purpose: "scripturi", model, inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens });

  if ((response.stop_reason as string) === "refusal") return null;
  const text = response.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map(b => b.text)
    .join("\n");

  let value: T;
  try {
    value = extractJson(text) as T;
  } catch {
    return null;
  }
  if (useCache && (!opts.accept || opts.accept(value))) await ctx.runMutation(internal.prospect.providerCache.setInternal, { provider: "llm", key, value });
  return { value, cached: false };
}
