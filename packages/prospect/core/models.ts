import { usd } from "./ro_format";
/**
 * The Claude models the app can use, their list prices, and which one each AI
 * task uses (scripts-simplify-plan.md, Part D). The only place model ids and
 * prices live: spend caps (budget.ts), the email cost estimate (email_rank.ts),
 * the script dropdowns and the Credits page all read from here.
 *
 * Prices: USD per million tokens, Anthropic list prices (checked 2026-11-14).
 * Haiku 5.5 doubles above 100K input tokens; no call in this app gets near that.
 */

export type ModelTier = "haiku" | "sonnet" | "opus";

export const MODEL_TIERS: readonly ModelTier[] = ["haiku", "sonnet", "opus"];

export interface ModelInfo { id: string; label: string; hint: string; inUsd: number; outUsd: number }

export const MODELS: Record<ModelTier, ModelInfo> = {
  haiku: { id: "claude-haiku-5-5", label: "Haiku 5.5", hint: "Cel mai rapid și cel mai ieftin", inUsd: 0.1, outUsd: 0.5 },
  sonnet: { id: "claude-sonnet-5-5", label: "Sonnet 5.5", hint: "Echilibrat între calitate și cost", inUsd: 2, outUsd: 10 },
  opus: { id: "claude-opus-5-5", label: "Opus 5.5", hint: "Cea mai bună calitate, cel mai scump", inUsd: 4, outUsd: 20 },
};

/**
 * Each AI task: the tier it uses when nothing else is set, the env var older
 * deployments set to change it, and its usual tokens per run (for estimates;
 * from the prompts' sizes and max_tokens, rounded up).
 */
export const AI_TASKS = {
  companySummary: { label: "Rezumatul companiei", tier: "sonnet", env: "SUMMARY_MODEL", inTok: 30_000, outTok: 3_000 },
  contactResearch: { label: "Cercetarea persoanei", tier: "sonnet", env: "CONTACT_RESEARCH_MODEL", inTok: 25_000, outTok: 3_000 },
  aiNeeds: { label: "Nevoi AI", tier: "sonnet", env: "NEEDS_MODEL", inTok: 15_000, outTok: 3_000 },
  industryProfile: { label: "Profil de industrie", tier: "sonnet", env: "INDUSTRY_PROFILE_MODEL", inTok: 8_000, outTok: 6_000 },
  offers: { label: "Oferte", tier: "sonnet", env: "OFFERS_MODEL", inTok: 12_000, outTok: 4_000 },
  outreach: { label: "Mesaje de prospectare", tier: "sonnet", env: "OUTREACH_MODEL", inTok: 15_000, outTok: 6_000 },
  followUps: { label: "Follow-up-uri", tier: "sonnet", env: "OUTREACH_MODEL", inTok: 8_000, outTok: 2_500 },
  contactSources: { label: "Clasificarea rezultatelor de căutare", tier: "haiku", env: "CONTACT_SOURCES_MODEL", inTok: 40_000, outTok: 6_000 },
  emailAnalyse: { label: "Rezumatul emailurilor", tier: "opus", env: "EMAIL_RESUME_MODEL", inTok: 6_000, outTok: 800 },
  emailReply: { label: "Răspunsuri la emailuri", tier: "opus", env: "EMAIL_REPLY_MODEL", inTok: 8_000, outTok: 1_500 },
  equipmentExtract: { label: "Extragerea echipamentelor", tier: "haiku", env: "EQUIPMENT_MODEL", inTok: 12_000, outTok: 2_000 },
  equipmentPredict: { label: "Estimarea echipamentelor", tier: "sonnet", env: "EQUIPMENT_PREDICT_MODEL", inTok: 8_000, outTok: 3_000 },
  weeklyReport: { label: "Paragraful raportului săptămânal", tier: "haiku", env: "WEEKLY_REPORT_MODEL", inTok: 4_000, outTok: 2_000 },
} as const satisfies Record<string, { label: string; tier: ModelTier; env: string; inTok: number; outTok: number }>;

export type AiTask = keyof typeof AI_TASKS;
export const AI_TASK_KEYS = Object.keys(AI_TASKS) as AiTask[];

export function isTier(x: unknown): x is ModelTier {
  return typeof x === "string" && (MODEL_TIERS as readonly string[]).includes(x);
}

/** Saved per-task defaults (appSettings "aiModels"); anything unknown is dropped. */
export function savedTiersFrom(raw: unknown): Partial<Record<AiTask, ModelTier>> {
  const out: Partial<Record<AiTask, ModelTier>> = {};
  const r = (raw ?? {}) as Record<string, unknown>;
  for (const k of AI_TASK_KEYS) if (isTier(r[k])) out[k] = r[k] as ModelTier;
  return out;
}

export type ModelSource = "run" | "saved" | "env" | "default";

/**
 * The model a task runs on: the run's choice, then the saved default, then the
 * task's env var (kept so existing deployments keep working), then the catalog.
 * The env var holds a raw id, so it may name a model outside the catalog.
 */
export function resolveModel(
  task: AiTask,
  run?: unknown,
  saved?: Partial<Record<AiTask, ModelTier>> | null,
  env?: Record<string, string | undefined>,
): { id: string; tier: ModelTier | null; source: ModelSource } {
  if (isTier(run)) return { id: MODELS[run].id, tier: run, source: "run" };
  const s = saved?.[task];
  if (s) return { id: MODELS[s].id, tier: s, source: "saved" };
  const e = env?.[AI_TASKS[task].env];
  if (e && /^[a-z0-9][a-z0-9.@-]{2,60}$/.test(e)) return { id: e, tier: tierOf(e), source: "env" };
  const d = AI_TASKS[task].tier;
  return { id: MODELS[d].id, tier: d, source: "default" };
}

/** The catalog tier of a model id, by family name ("claude-opus-…" → opus). */
export function tierOf(id: string | null | undefined): ModelTier | null {
  if (!id) return null;
  return MODEL_TIERS.find((t) => id.includes(t)) ?? null;
}

/** Display name for a model id: catalog label, else the id itself. */
export function modelLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  const t = MODEL_TIERS.find((x) => MODELS[x].id === id);
  return t ? MODELS[t].label : id;
}

/**
 * Cost of a call. Unknown ids are priced by family; anything else like Sonnet,
 * so a spend cap errs on the safe side.
 */
export function costUsd(id: string, inputTokens: number, outputTokens: number): number {
  const m = MODELS[tierOf(id) ?? "sonnet"];
  return (inputTokens / 1e6) * m.inUsd + (outputTokens / 1e6) * m.outUsd;
}

/** Usual cost of one run of a task on a tier. */
export function taskRunUsd(task: AiTask, tier: ModelTier): number {
  const t = AI_TASKS[task];
  return costUsd(MODELS[tier].id, t.inTok, t.outTok);
}

/** An estimate before a run: "~0,06 $". */
export function usdShort(n: number): string {
  return usd(n, { approx: true });
}
