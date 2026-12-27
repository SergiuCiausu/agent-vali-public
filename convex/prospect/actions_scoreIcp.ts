/**
 * `score-icp`: Convex port of src/scripts/score_icp.ts, so scoring works where
 * the local JSONL files don't exist (Netlify). Same rules (src/core/icp_score.ts),
 * with every input from convex/icpRescore.ts (discovery, contacts, financials, ANAF).
 *
 *  - discovered leads: score, then move to qualified (or rejected).
 *  - rescore: true, or a single lead: score leads at any later stage too, and
 *    never move their stage (pipeline-50-plan.md, #4).
 *  - dryRun: true: score and report the spread of tiers and rejections, write nothing.
 */
import { internalAction } from "../_readOnly";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import { makeConvexRunCtx } from "./_runCtx";
import { scoreOne } from "./icpRescore";
import { REASON_LABELS, type Qualification } from "../../packages/prospect/core/icp_score";

function newUlid(): string {
  const t = Date.now().toString(36).toUpperCase().padStart(10, "0");
  const r = Array.from({ length: 16 }, () => Math.floor(Math.random() * 32).toString(32).toUpperCase()).join("");
  return (t + r).slice(0, 26);
}

/** Closed as not a fit: a rescore has nothing to say about these. */
const CLOSED = new Set(["rejected", "audit_declined", "lost"]);

export const run = internalAction({
  args: {
    runId: v.string(),
    opts: v.object({ leadId: v.optional(v.string()), rescore: v.optional(v.boolean()), dryRun: v.optional(v.boolean()) }),
  },
  handler: async (ctx, { runId, opts }): Promise<void> => {
    const rc = makeConvexRunCtx(ctx, runId);
    const done = async (status: "ok" | "error", summary: string, data: unknown = null) => {
      await rc.flush();
      await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, { runId, status, summary, data });
    };
    const dry = opts.dryRun === true;
    try {
      const cfg = (await ctx.runQuery(internal.prospect.config.getInternal, { key: "qualification" })) as Qualification | null;
      if (!cfg) return await done("error", "Configurația qualification nu este încă în Convex. Rulați: tsx src/scripts/seed_convex.ts --only config");

      rc.log("info", "step", { id: "pick" });
      const all = await ctx.runQuery(internal.prospect.enrichData.leadStages, {});
      const targets = opts.leadId ? all.filter(l => l.ulid === opts.leadId) : all;
      if (targets.length === 0) return await done("error", opts.leadId ? `Leadul ${opts.leadId} nu a fost găsit.` : "Niciun lead de evaluat.");

      const counts = { qualified: 0, rejected: 0, rescored: 0, skipped: 0 };
      const tiers: Record<string, number> = {};
      const rejectedBy: Record<string, number> = {};
      const sample: Array<{ leadId: string; stage: string | null; score: number; tier: string; reasons: string[] }> = [];
      for (const t of targets) {
        const isNew = t.stage === "discovered";
        const rescoring = !isNew && t.stage !== null && !CLOSED.has(t.stage) && (opts.rescore === true || dry);
        if (!isNew && !rescoring) { counts.skipped++; continue; }

        rc.log("info", "step", { id: "signals" });
        const scored = await scoreOne(ctx, cfg, t.ulid);
        if (!scored) { counts.skipped++; continue; }
        rc.log("info", "step", { id: "rules" });
        const { result } = scored;
        tiers[result.tier] = (tiers[result.tier] ?? 0) + 1;
        if (result.rejected) for (const r of result.reasons) rejectedBy[r] = (rejectedBy[r] ?? 0) + 1;
        if (sample.length < 200) sample.push({ leadId: t.ulid, stage: t.stage, score: result.score, tier: result.tier, reasons: result.reasons });

        const ts = new Date().toISOString();
        if (!dry) {
          await ctx.runMutation(internal.prospect.ledger.appendRecordInternal, {
            ulid: newUlid(), entityType: "lead", entityId: t.ulid, ledgerKind: "icp_score",
            ts, actor: "system", runId, source: "system", payload: result,
          });
        }
        rc.log("info", "scored", { leadId: t.ulid, score: result.score, tier: result.tier, reasons: result.reasons, dryRun: dry });

        if (rescoring) { counts.rescored++; continue; }
        const to = result.rejected ? "rejected" : "qualified";
        counts[to]++;
        if (dry) continue;
        rc.log("info", "step", { id: "stage" });
        await ctx.runMutation(internal.prospect.ledger.appendRecordInternal, {
          ulid: newUlid(), entityType: "lead", entityId: t.ulid, ledgerKind: "stage",
          ts, actor: "system", runId, source: "system",
          payload: { from: t.stage, to, reason: result.rejected ? result.reasons.join(",") : `score=${result.score},tier=${result.tier}` },
        });
      }

      const tierText = Object.entries(tiers).map(([k, n]) => `${n} ${k}`).join(", ") || "niciunul";
      const rejText = Object.entries(rejectedBy).map(([k, n]) => `${REASON_LABELS[k] ?? k}: ${n}`).join(", ");
      const head = dry
        ? `Simulare, nu s-a scris nimic. S-ar califica: ${counts.qualified}, s-ar respinge: ${counts.rejected}, rescorate: ${counts.rescored}, omise: ${counts.skipped}`
        : `Scor ICP: calificate: ${counts.qualified}, respinse: ${counts.rejected}, rescorate: ${counts.rescored}, omise: ${counts.skipped}`;
      await done("ok", `${head} · niveluri: ${tierText}${rejText ? ` · motive de respingere: ${rejText}` : ""}.`, { ...counts, tiers, rejectedBy, dryRun: dry, leads: sample });
    } catch (err) {
      await done("error", (err as Error).message ?? String(err));
    }
  },
});
