"use node";
/**
 * Queued script `seap` (per lead): the company's public-procurement records in
 * SEAP/SICAP (seap-equipment-plan.md, phase 1). Free, no AI.
 *
 *   1. CUI → SEAP entity ids, as supplier and as contracting authority.
 *   2. Every direct acquisition where the lead is the supplier (what it sells).
 *   3. Item lines for a capped number of them (getView, one call each).
 *   4. As buyer, when the lead is a contracting authority (state-owned plants):
 *      its direct acquisitions and award notices, with each notice's winners.
 *   5. Save: records, the lead's summary, and the evidence digest.
 *
 * Award notices the lead WON have no list filter in the API; they come from the
 * data.gov.ro files in phase 2. Doesn't change the lead's stage.
 */
import { internalAction, type ActionCtx } from "../_readOnly";
import { internal } from "../_generated/api";
import { v } from "convex/values";
import { makeConvexRunCtx, type ConvexRunCtx } from "./_runCtx";
import { roCount } from "../../packages/prospect/core/ro_format";
import {
  DEFAULT_MAX_VIEWS, MAX_NOTICE_CONTRACTS, MAX_VIEWS, SEAP_API, SEAP_MAX_PAGES, SEAP_PAGE_SIZE, SEAP_REFERER,
  cuiDigits, fromDirectList, fromNotice, isAcceptedDirect, noticeContractsBody, pickEntity, pickViewsToFetch, withView,
  type ComboRow, type DirectListRow, type DirectView, type NoticeContractRow, type NoticeListRow, type SeapRecord, type SeapRole,
} from "../../packages/prospect/core/seap";

const UA = "Mozilla/5.0 (compatible; LeadScout/0.3; seap)";
const TIMEOUT_MS = 20_000;
/** SEAP publishes no rate limit: one request at a time, with a short pause. */
const PAUSE_MS = 400;
/** Records per save call, well under Convex's per-mutation limits. */
const SAVE_SLICE = 200;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Business = { name?: { raw?: string }; national_ids?: { cui?: string | null } } | null | undefined;

class SeapError extends Error {}

/** One call to the public API. Retried once on a network error or a 5xx; a 4xx is final. */
async function seap<T>(path: string, body?: unknown): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${SEAP_API}/${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          Accept: "application/json",
          "User-Agent": UA,
          // getView and the notice endpoints answer 403 "Referrer cannot be null" without it.
          Referer: SEAP_REFERER,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: ctrl.signal,
      });
      if (res.status >= 400 && res.status < 500) throw new SeapError(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch (err) {
      if (err instanceof SeapError || attempt >= 2) {
        throw new SeapError((err as Error).name === "AbortError" ? `nu a răspuns în ${TIMEOUT_MS / 1000} secunde` : (err as Error).message);
      }
      await sleep(PAUSE_MS * 3);
    } finally {
      clearTimeout(timer);
    }
  }
}

async function findEntity(kind: "searchSuppliers" | "searchContractingAuthorities", cui: string) {
  const res = await seap<{ items?: ComboRow[] }>(`ComboPub/${kind}?pageIndex=0&pageSize=10&filter=${encodeURIComponent(cui)}`);
  return pickEntity(cui, res.items);
}

/** Every direct acquisition of one side, page by page. Rejected or cancelled ones are left out. */
async function directAcquisitions(filter: { supplierId: number } | { contractingAuthorityId: number }, role: SeapRole) {
  const out: SeapRecord[] = [];
  let total = 0;
  for (let page = 0; page < SEAP_MAX_PAGES; page++) {
    if (page) await sleep(PAUSE_MS);
    const res = await seap<{ total?: number; items?: DirectListRow[] }>("DirectAcquisitionCommon/GetDirectAcquisitionList/", {
      pageIndex: page, pageSize: SEAP_PAGE_SIZE, ...filter,
    });
    const items = res.items ?? [];
    total = typeof res.total === "number" ? res.total : items.length;
    for (const row of items) {
      if (!isAcceptedDirect(row)) continue;
      const r = fromDirectList(row, role);
      if (r) out.push(r);
    }
    if (items.length < SEAP_PAGE_SIZE || (page + 1) * SEAP_PAGE_SIZE >= total) break;
  }
  return { records: out, total };
}

/** Award notices of a contracting authority, with the winners of the newest `MAX_NOTICE_CONTRACTS`. */
async function awardNotices(rc: ConvexRunCtx, authorityId: number) {
  const notices: NoticeListRow[] = [];
  for (let page = 0; page < SEAP_MAX_PAGES; page++) {
    if (page) await sleep(PAUSE_MS);
    const res = await seap<{ total?: number; items?: NoticeListRow[] }>("NoticeCommon/GetCANoticeList/", {
      pageIndex: page, pageSize: 500, contractingAuthorityId: authorityId, sysNoticeTypeIds: [3, 13],
    });
    const items = res.items ?? [];
    notices.push(...items);
    if (items.length < 500 || notices.length >= (res.total ?? 0)) break;
  }
  notices.sort((a, b) => String(b.noticeStateDate ?? "").localeCompare(String(a.noticeStateDate ?? "")));
  const out: SeapRecord[] = [];
  let failed = 0;
  for (const [i, n] of notices.entries()) {
    let contracts: NoticeContractRow[] | null = null;
    if (i < MAX_NOTICE_CONTRACTS && typeof n.caNoticeId === "number") {
      if (await rc.isCancelled()) break;
      await sleep(PAUSE_MS);
      try {
        contracts = (await seap<{ items?: NoticeContractRow[] }>("C_PUBLIC_CANotice/GetCANoticeContracts", noticeContractsBody(n.caNoticeId))).items ?? [];
      } catch {
        failed++;
      }
    }
    const r = fromNotice(n, contracts);
    if (r) out.push(r);
  }
  return { records: out, failed };
}

interface Opts { leadId: string; asAuthority: boolean; maxViews: number }

const CANCELLED = "Oprit înainte de salvare. Nu s-a schimbat nimic.";

async function checkLead(ctx: ActionCtx, rc: ConvexRunCtx, runId: string, o: Opts): Promise<{ status: "ok" | "error" | "cancelled"; summary: string; data: unknown }> {
  // --- load ---------------------------------------------------------------
  rc.log("info", "step", { id: "load" });
  const lead = await ctx.runQuery(internal.prospect.leads.getInternal, { id: o.leadId });
  const business = lead?.business as Business;
  const company = business?.name?.raw?.trim();
  if (!lead || !company) return { status: "error", summary: `Leadul ${o.leadId} nu a fost găsit sau nu are numele companiei.`, data: null };
  const cui = cuiDigits(business?.national_ids?.cui ?? null);
  if (!cui) return { status: "error", summary: `${company}: leadul nu are CUI, iar SEAP se caută după CUI. Completați CUI-ul și rulați din nou.`, data: null };
  rc.log("info", "lead", { leadId: o.leadId, company, cui, asAuthority: o.asAuthority, maxViews: o.maxViews });

  // --- entity -------------------------------------------------------------
  rc.log("info", "step", { id: "entity" });
  let supplier: { id: number; name: string | null } | null;
  let authority: { id: number; name: string | null } | null = null;
  try {
    supplier = await findEntity("searchSuppliers", cui);
    if (o.asAuthority) {
      await sleep(PAUSE_MS);
      authority = await findEntity("searchContractingAuthorities", cui);
    }
  } catch (err) {
    return { status: "error", summary: `${company}: SEAP nu a putut fi interogat (${(err as Error).message}). Nu s-a schimbat nimic; încercați din nou mai târziu.`, data: null };
  }
  rc.log("info", "entity", { supplierId: supplier?.id ?? null, authorityId: authority?.id ?? null });
  if (await rc.isCancelled()) return { status: "cancelled", summary: CANCELLED, data: null };

  const notes: string[] = [];
  let records: SeapRecord[] = [];

  // --- supplier -----------------------------------------------------------
  rc.log("info", "step", { id: "supplier" });
  let supplierTotal = 0;
  if (supplier) {
    try {
      const res = await directAcquisitions({ supplierId: supplier.id }, "supplier");
      records.push(...res.records);
      supplierTotal = res.total;
      rc.log("info", "supplier", { records: res.records.length, total: res.total });
    } catch (err) {
      return { status: "error", summary: `${company}: lista achizițiilor directe din SEAP nu a putut fi citită (${(err as Error).message}). Nu s-a schimbat nimic.`, data: null };
    }
  }
  if (await rc.isCancelled()) return { status: "cancelled", summary: CANCELLED, data: null };

  // --- authority ------------------------------------------------------------
  rc.log("info", "step", { id: "authority" });
  let noticeFailures = 0;
  if (authority) {
    try {
      await sleep(PAUSE_MS);
      const direct = await directAcquisitions({ contractingAuthorityId: authority.id }, "authority");
      await sleep(PAUSE_MS);
      const awards = await awardNotices(rc, authority.id);
      noticeFailures = awards.failed;
      records.push(...direct.records, ...awards.records);
      rc.log("info", "authority", { direct: direct.records.length, awards: awards.records.length, contractFailures: awards.failed });
    } catch (err) {
      notes.push(`Cumpărările ca autoritate contractantă nu au putut fi citite (${(err as Error).message}).`);
      rc.log("warn", "authority_failed", { reason: (err as Error).message });
    }
  }
  if (await rc.isCancelled()) return { status: "cancelled", summary: CANCELLED, data: null };

  // --- views --------------------------------------------------------------
  rc.log("info", "step", { id: "views" });
  const toRead = pickViewsToFetch(records, o.maxViews);
  const byKey = new Map(records.map((r) => [r.key, r]));
  let viewsRead = 0;
  let viewsFailed = 0;
  for (const r of toRead) {
    if (await rc.isCancelled()) break;
    await sleep(PAUSE_MS);
    try {
      const view = await seap<DirectView>(`PublicDirectAcquisition/getView/${r.key.slice("direct:".length)}`);
      byKey.set(r.key, withView(r, view));
      viewsRead++;
    } catch {
      viewsFailed++;
    }
  }
  records = [...byKey.values()];
  rc.log("info", "views", { read: viewsRead, failed: viewsFailed, asked: toRead.length });
  if (viewsFailed) notes.push(`${roCount(viewsFailed, "detaliu nu a putut fi citit", "detalii nu au putut fi citite")}; rulați din nou ca să le completați.`);
  if (noticeFailures) notes.push(`Câștigătorii a ${roCount(noticeFailures, "anunț", "anunțuri")} nu au putut fi citiți.`);
  if (await rc.isCancelled()) return { status: "cancelled", summary: CANCELLED, data: null };

  // --- save ---------------------------------------------------------------
  rc.log("info", "step", { id: "save" });
  let created = 0;
  let total = 0;
  const base = { leadId: o.leadId, runId, entityId: supplier?.id ?? null, authorityId: authority?.id ?? null, company };
  for (let i = 0; i === 0 || i < records.length; i += SAVE_SLICE) {
    const slice = records.slice(i, i + SAVE_SLICE);
    const final = i + SAVE_SLICE >= records.length;
    const res = await ctx.runMutation(internal.prospect.seapRecords.upsertForLeadInternal, { ...base, records: slice, final });
    created += res.created;
    if (res.total != null) total = res.total;
  }

  const sold = records.filter((r) => r.role === "supplier").length;
  const bought = records.filter((r) => r.role === "authority").length;
  const parts = [
    supplier ? `${roCount(sold, "achiziție directă", "achiziții directe")} ca furnizor` : "nu apare în SEAP ca furnizor",
    o.asAuthority ? (authority ? `${roCount(bought, "înregistrare", "înregistrări")} ca autoritate contractantă` : null) : null,
    viewsRead ? `detalii citite pentru ${viewsRead}` : null,
    created ? `${created} noi` : total ? "nimic nou" : null,
  ].filter(Boolean);
  if (supplier && supplierTotal > sold) notes.push(`${supplierTotal - sold} achiziții respinse sau anulate au fost omise.`);
  return {
    status: "ok",
    summary: `${company}: ${parts.join(" · ")}.${notes.length ? ` ${notes.join(" ")}` : ""}`,
    data: { leadId: o.leadId, cui, supplierId: supplier?.id ?? null, authorityId: authority?.id ?? null, sold, bought, viewsRead, viewsFailed, created, total },
  };
}

function toViews(x: unknown): number {
  const n = typeof x === "number" ? x : typeof x === "string" && x.trim() ? Number(x) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), MAX_VIEWS) : DEFAULT_MAX_VIEWS;
}

function toBool(x: unknown, fallback: boolean): boolean {
  if (typeof x === "boolean") return x;
  if (x === "true") return true;
  if (x === "false") return false;
  return fallback;
}

export const run = internalAction({
  args: {
    runId: v.string(),
    opts: v.object({
      leadId: v.string(),
      asAuthority: v.optional(v.union(v.boolean(), v.string())),
      maxViews: v.optional(v.union(v.number(), v.string())),
    }),
  },
  handler: async (ctx, { runId, opts }): Promise<void> => {
    const rc = makeConvexRunCtx(ctx, runId);
    const done = async (status: "ok" | "error" | "cancelled", summary: string, data: unknown = null) => {
      await rc.flush();
      await ctx.runMutation(internal.prospect.scriptRuns.markDoneInternal, { runId, status, summary, data });
    };
    try {
      const out = await checkLead(ctx, rc, runId, {
        leadId: opts.leadId,
        asAuthority: toBool(opts.asAuthority, true),
        maxViews: toViews(opts.maxViews),
      });
      await done(out.status, out.summary, out.data);
    } catch (err) {
      await done("error", (err as Error).message.replace(/^.*Uncaught Error: /, ""));
    }
  },
});
